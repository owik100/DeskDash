namespace DeskDash.Core.Platform;

/// <summary>What plays in one media session.</summary>
/// <param name="Title">Track or video title; empty when the app gives none.</param>
/// <param name="Artist">Artist, or the channel for a video; null when the app gives none.</param>
/// <param name="Album">Album; null when the app gives none.</param>
/// <param name="SourceId">The session's id among <see cref="IMediaController.GetSources"/>, e.g. "Spotify.exe" or "MSEdge".</param>
/// <param name="SourceName">The app's name for people, e.g. "Spotify" or "Edge".</param>
/// <param name="Position">How far into the track; null when the app reports no timeline.</param>
/// <param name="Duration">The track's length; null when the app reports no timeline (or a length of zero).</param>
/// <param name="CanSeek">The app lets the position be changed (<see cref="IMediaController.Seek"/>).</param>
public sealed record MediaSession(
    string Title,
    string? Artist,
    string? Album,
    string SourceId,
    string SourceName,
    bool IsPlaying,
    bool CanPlayPause,
    bool CanPrevious,
    bool CanNext,
    TimeSpan? Position,
    TimeSpan? Duration,
    bool CanSeek = false);

/// <summary>One app that has a media session (playing or paused), to choose what is shown and controlled.</summary>
/// <param name="Id">
/// The app's id as the system gives it ("Spotify.exe", "MSEdge"); a second session of the same app gets "#2" after it,
/// and so on.
/// </param>
/// <param name="Name">The app's name for people.</param>
/// <param name="IsCurrent">The one the system calls current (Windows' media flyout shows it).</param>
public sealed record MediaSource(string Id, string Name, bool IsPlaying, bool IsCurrent);

/// <summary>The cover of the current track as the app gives it.</summary>
/// <param name="ContentType">"image/png" or "image/jpeg".</param>
/// <param name="Color">The cover's color as "#rrggbb" (<see cref="CoverColor"/>); null when it could not be read.</param>
public sealed record MediaArt(byte[] Bytes, string ContentType, string? Color = null);

/// <summary>
/// Reads and controls the media sessions, each by its id (<see cref="MediaSource.Id"/>; which one is shown is
/// <c>MediaSelection</c>'s choice). Expected failures (nothing playing, an id no longer there, the app does not offer
/// the control) throw <see cref="PlatformException"/>.
/// </summary>
public interface IMediaController
{
    /// <summary>The apps with a media session now, in the system's order; empty when nothing plays or is paused.</summary>
    IReadOnlyList<MediaSource> GetSources();

    /// <summary>The session with this id, or null when it is no longer there.</summary>
    MediaSession? GetSession(string sourceId);

    /// <summary>
    /// The cover of the track last read by <see cref="GetSession"/>, or null when it has none (yet: apps often set it
    /// a moment after the title). Returns the same instance until the cover changes, so callers can compare by reference.
    /// </summary>
    MediaArt? GetArt();

    /// <summary>Plays when paused, pauses when playing.</summary>
    void PlayPause(string sourceId);

    void Next(string sourceId);

    void Previous(string sourceId);

    /// <summary>Goes to a place in the track, from its start; past its end, to its end.</summary>
    void Seek(string sourceId, TimeSpan position);

    /// <summary>
    /// The app's own volume (0–100, as in Windows' volume mixer), or null when the system has none for it (it plays
    /// no sound now, or its sound cannot be told apart).
    /// </summary>
    int? GetAppVolume(string sourceId);

    /// <summary>Sets the app's own volume (0–100), on all of its sounds.</summary>
    void SetAppVolume(string sourceId, int level);
}
