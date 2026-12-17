using DeskDash.Core.Platform;
using Windows.ApplicationModel;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;
using PlaybackStatus = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus;

namespace DeskDash.Platform.Windows.Media;

/// <summary>
/// The media sessions through the system media transport controls: Spotify, browsers, VLC, Media Player and any app
/// that reports what it plays (Windows' media flyout shows the same). Each app's own volume through its audio sessions
/// (<see cref="AppVolumes"/>). No administrator rights.
/// <para>
/// <see cref="GetSession"/> and <see cref="GetArt"/> are called by one provider loop, in that order; the actions come
/// from request threads and touch nothing those two keep.
/// </para>
/// </summary>
public sealed class WindowsMediaController : IMediaController, IDisposable
{
    /// <summary>How long a call to Windows may take; an app that does not answer must not hold the provider up.</summary>
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(2);

    /// <summary>Covers over this size are left out: apps give a few hundred kB at most.</summary>
    private const ulong MaxArtBytes = 4 * 1024 * 1024;

    /// <summary>
    /// How many times the cover of one track is looked for: apps often set it a moment after the title, some never.
    /// At the provider's 500 ms, five seconds.
    /// </summary>
    private const int ArtAttempts = 10;

    private readonly Lock _managerGate = new();
    private readonly Dictionary<string, string> _sourceNames = new(StringComparer.Ordinal);
    private readonly AppVolumes _volumes = new();
    private GlobalSystemMediaTransportControlsSessionManager? _manager;

    // The track last read by GetCurrentSession, for GetArt.
    private GlobalSystemMediaTransportControlsSessionMediaProperties? _properties;
    private string? _trackKey;
    private string? _artKey;
    private MediaArt? _art;
    private int _artTries;

    public IReadOnlyList<MediaSource> GetSources()
    {
        var currentApp = Manager().GetCurrentSession()?.SourceAppUserModelId;
        var sources = new List<MediaSource>();
        foreach (var (id, session, playback) in Sessions())
        {
            var app = session.SourceAppUserModelId ?? "";

            // The current one: the first session of its app (a second one of the same app cannot be told apart).
            sources.Add(new MediaSource(
                id,
                SourceName(app),
                playback.PlaybackStatus == PlaybackStatus.Playing,
                IsCurrent: currentApp is not null && id == app && app == currentApp));
        }

        return sources;
    }

    public MediaSession? GetSession(string sourceId)
    {
        if (Find(sourceId) is not { } found)
        {
            _properties = null;
            _trackKey = null;
            return null;
        }

        var (session, playback) = found;

        var properties = Wait(session.TryGetMediaPropertiesAsync(), "what plays");
        var app = session.SourceAppUserModelId ?? "";
        var title = properties?.Title ?? "";
        var artist = NullIfEmpty(properties?.Artist) ?? NullIfEmpty(properties?.AlbumArtist);
        var album = NullIfEmpty(properties?.AlbumTitle);
        _properties = properties;
        _trackKey = string.Join('\u001f', sourceId, title, artist, album);

        var controls = playback.Controls;
        var playing = playback.PlaybackStatus == PlaybackStatus.Playing;
        var timeline = session.GetTimelineProperties();
        var (position, duration) = timeline is null
            ? (null, null)
            : MediaTimeline.Read(timeline.StartTime, timeline.EndTime, timeline.Position, timeline.LastUpdatedTime, DateTimeOffset.UtcNow, playing);

        return new MediaSession(
            title,
            artist,
            album,
            sourceId,
            SourceName(app),
            playing,
            CanPlayPause: controls.IsPlayPauseToggleEnabled || controls.IsPlayEnabled || controls.IsPauseEnabled,
            CanPrevious: controls.IsPreviousEnabled,
            CanNext: controls.IsNextEnabled,
            position,
            duration,
            CanSeek: controls.IsPlaybackPositionEnabled);
    }

    public MediaArt? GetArt()
    {
        if (_trackKey is null)
        {
            return null;
        }

        if (_trackKey != _artKey)
        {
            _artKey = _trackKey;
            _art = null;
            _artTries = 0;
        }

        if (_art is null && _artTries < ArtAttempts && _properties?.Thumbnail is { } thumbnail)
        {
            _artTries++;
            _art = ReadArt(thumbnail);
        }

        return _art;
    }

    public void PlayPause(string sourceId)
    {
        var session = RequireSession(sourceId);
        var playback = session.GetPlaybackInfo();
        var controls = playback.Controls;
        var playing = playback.PlaybackStatus == PlaybackStatus.Playing;
        var done = playing && controls.IsPauseEnabled ? Wait(session.TryPauseAsync(), "pause")
            : !playing && controls.IsPlayEnabled ? Wait(session.TryPlayAsync(), "play")
            : controls.IsPlayPauseToggleEnabled && Wait(session.TryTogglePlayPauseAsync(), "play or pause");
        if (!done)
        {
            throw new PlatformException($"{SourceName(session.SourceAppUserModelId ?? "")} did not {(playing ? "pause" : "play")}");
        }
    }

    public void Next(string sourceId)
    {
        var session = RequireSession(sourceId);
        if (!session.GetPlaybackInfo().Controls.IsNextEnabled || !Wait(session.TrySkipNextAsync(), "next track"))
        {
            throw new PlatformException($"{SourceName(session.SourceAppUserModelId ?? "")} does not offer a next track");
        }
    }

    public void Previous(string sourceId)
    {
        var session = RequireSession(sourceId);
        if (!session.GetPlaybackInfo().Controls.IsPreviousEnabled || !Wait(session.TrySkipPreviousAsync(), "previous track"))
        {
            throw new PlatformException($"{SourceName(session.SourceAppUserModelId ?? "")} does not offer a previous track");
        }
    }

    public void Seek(string sourceId, TimeSpan position)
    {
        var session = RequireSession(sourceId);
        var timeline = session.GetTimelineProperties();
        // The app's timeline may not start at zero: the place is counted from its start, and kept inside it.
        var start = timeline?.StartTime ?? TimeSpan.Zero;
        var end = timeline?.EndTime ?? TimeSpan.Zero;
        var target = start + (position < TimeSpan.Zero ? TimeSpan.Zero : position);
        if (end > start && target > end)
        {
            target = end;
        }

        if (!session.GetPlaybackInfo().Controls.IsPlaybackPositionEnabled
            || !Wait(session.TryChangePlaybackPositionAsync(target.Ticks), "moving in the track"))
        {
            throw new PlatformException($"{SourceName(session.SourceAppUserModelId ?? "")} does not offer moving in the track");
        }
    }

    public int? GetAppVolume(string sourceId) => _volumes.Get(MediaSourceIds.AppOf(sourceId));

    public void SetAppVolume(string sourceId, int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);
        var app = MediaSourceIds.AppOf(sourceId);
        if (!_volumes.Set(app, level))
        {
            throw new PlatformException($"{SourceName(app)} has no volume of its own in Windows now");
        }
    }

    public void Dispose() => _volumes.Dispose();

    /// <summary>The open sessions with their ids (<see cref="MediaSourceIds.Of"/>), in Windows' order.</summary>
    private List<(string Id, GlobalSystemMediaTransportControlsSession Session, GlobalSystemMediaTransportControlsSessionPlaybackInfo Playback)> Sessions()
    {
        var open = new List<(GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionPlaybackInfo)>();
        foreach (var session in Manager().GetSessions())
        {
            if (session.GetPlaybackInfo() is { } playback && playback.PlaybackStatus != PlaybackStatus.Closed)
            {
                open.Add((session, playback));
            }
        }

        var ids = MediaSourceIds.Of(open.Select(s => s.Item1.SourceAppUserModelId ?? "").ToList());
        return open.Select((s, i) => (ids[i], s.Item1, s.Item2)).ToList();
    }

    private (GlobalSystemMediaTransportControlsSession Session, GlobalSystemMediaTransportControlsSessionPlaybackInfo Playback)? Find(string sourceId) =>
        Sessions().FirstOrDefault(s => s.Id == sourceId) is { Session: not null } found ? (found.Session, found.Playback) : null;

    private GlobalSystemMediaTransportControlsSession RequireSession(string sourceId) =>
        Find(sourceId)?.Session ?? throw new PlatformException("Nothing is playing");

    /// <summary>The session manager, asked for once; a failed request is tried again on the next call.</summary>
    private GlobalSystemMediaTransportControlsSessionManager Manager()
    {
        lock (_managerGate)
        {
            return _manager ??= Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), "media sessions");
        }
    }

    private string SourceName(string appId)
    {
        lock (_sourceNames)
        {
            if (!_sourceNames.TryGetValue(appId, out var name))
            {
                name = StoreAppName(appId) ?? MediaSourceNames.FromAppId(appId);
                _sourceNames[appId] = name;
            }

            return name;
        }
    }

    /// <summary>A Store app's own display name ("Media Player"); null for desktop apps or when Windows does not know it.</summary>
    private static string? StoreAppName(string appId)
    {
        if (!appId.Contains('!'))
        {
            return null;
        }

        try
        {
            return NullIfEmpty(AppInfo.GetFromAppUserModelId(appId)?.DisplayInfo?.DisplayName);
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or ArgumentException)
        {
            return null;
        }
    }

    /// <summary>The cover's bytes, or null when the app gives an empty, huge or unknown image, or does not answer.</summary>
    private static MediaArt? ReadArt(IRandomAccessStreamReference thumbnail)
    {
        try
        {
            using var stream = Wait(thumbnail.OpenReadAsync(), "cover");
            if (stream.Size == 0 || stream.Size > MaxArtBytes)
            {
                return null;
            }

            using var reader = new DataReader(stream);
            Wait(reader.LoadAsync((uint)stream.Size), "cover");
            var bytes = new byte[reader.UnconsumedBufferLength];
            reader.ReadBytes(bytes);
            return ImageKind.Of(bytes) is { } type ? new MediaArt(bytes, type, CoverPixels.Read(bytes) is { } pixels ? CoverColor.Dominant(pixels, 4) : null) : null;
        }
        catch (Exception e) when (e is PlatformException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static string? NullIfEmpty(string? text) => string.IsNullOrWhiteSpace(text) ? null : text;

    private static T Wait<T>(IAsyncOperation<T> operation, string what)
    {
        try
        {
            return operation.AsTask().WaitAsync(CallTimeout).GetAwaiter().GetResult();
        }
        catch (TimeoutException)
        {
            operation.Cancel();
            throw new PlatformException($"Windows did not answer in time ({what})");
        }
    }
}
