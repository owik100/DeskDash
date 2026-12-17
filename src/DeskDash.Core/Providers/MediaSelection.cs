using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// Which media session media.now shows and the media actions control, for the whole PC (every device the same): the
/// one chosen on a device (media.setSource), or by itself ("auto"). Auto follows the app that last started playing,
/// so pausing a track keeps it on the screen (to play it again), and starting another app brings that one; when the
/// one followed goes away, the one the system calls current if it plays, else one that plays, else the current one.
/// A choice whose app goes away is dropped: back to auto. Kept in memory only.
/// </summary>
public sealed class MediaSelection(IMediaController media)
{
    /// <summary>The value of media.setSource that goes back to auto.</summary>
    public const string Auto = "auto";

    private readonly Lock _gate = new();
    private string? _chosen;
    private string? _followed;
    private HashSet<string> _playing = [];

    /// <summary>The source chosen on a device, or null for auto.</summary>
    public string? Chosen
    {
        get
        {
            lock (_gate)
            {
                return _chosen;
            }
        }
    }

    /// <summary>The sources now and the id of the one to show and control; null when there is none.</summary>
    public (string? Id, IReadOnlyList<MediaSource> Sources) Resolve()
    {
        var sources = media.GetSources();
        return (Follow(sources), sources);
    }

    /// <summary>The id to show among these sources (each call is a look at them: what started playing since the last).</summary>
    public string? Follow(IReadOnlyList<MediaSource> sources)
    {
        lock (_gate)
        {
            bool Has(string? id) => id is not null && sources.Any(s => s.Id == id);

            var started = sources.Where(s => s.IsPlaying && !_playing.Contains(s.Id)).ToList();
            _playing = sources.Where(s => s.IsPlaying).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
            if (started.Count > 0)
            {
                _followed = (started.FirstOrDefault(s => s.IsCurrent) ?? started[0]).Id;
            }
            else if (!Has(_followed))
            {
                var current = sources.FirstOrDefault(s => s.IsCurrent);
                _followed = (current is { IsPlaying: true } ? current : sources.FirstOrDefault(s => s.IsPlaying) ?? current ?? sources.FirstOrDefault())?.Id;
            }

            if (!Has(_chosen))
            {
                _chosen = null;
            }

            return _chosen ?? _followed;
        }
    }

    /// <summary>Shows and controls this source from now on; <see cref="Auto"/>: back to following by itself.</summary>
    public void Choose(string sourceId)
    {
        if (sourceId == Auto)
        {
            lock (_gate)
            {
                _chosen = null;
            }

            return;
        }

        if (!media.GetSources().Any(s => s.Id == sourceId))
        {
            throw new PlatformException($"No app plays as {sourceId} now");
        }

        lock (_gate)
        {
            _chosen = sourceId;
        }
    }

    /// <summary>The id to control now; throws when nothing plays.</summary>
    public string Require() => Resolve().Id ?? throw new PlatformException("Nothing is playing");
}
