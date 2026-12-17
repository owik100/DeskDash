using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>media.playPause {}: plays the current track when paused, pauses it when playing.</summary>
public sealed class MediaPlayPauseAction(IMediaController media) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.playPause",
        "Play or pause what plays now (media.now)",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.PlayPause();
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.next {}: the next track of the current media session.</summary>
public sealed class MediaNextAction(IMediaController media) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.next",
        "Skip to the next track of what plays now",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Next();
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.seek { "value": seconds }: a place in the current track, from its start (media.now's canSeek).</summary>
public sealed class MediaSeekAction(IMediaController media) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.seek",
        "Go to a place in the track that plays now, in seconds from its start, when media.now's canSeek is true",
        new ActionValue(DataValueType.Number, 0),
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Seek(TimeSpan.FromSeconds(value.GetDouble()));
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.prev {}: the previous track (most apps go back to the start first when a track has played a while).</summary>
public sealed class MediaPreviousAction(IMediaController media) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.prev",
        "Go back to the previous track of what plays now",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Previous();
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}
