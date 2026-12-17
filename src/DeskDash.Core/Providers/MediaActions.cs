using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>media.playPause {}: plays the track of media.now when paused, pauses it when playing.</summary>
public sealed class MediaPlayPauseAction(IMediaController media, MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.playPause",
        "Play or pause what plays now (media.now)",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.PlayPause(selection.Require());
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.next {}: the next track of media.now's app.</summary>
public sealed class MediaNextAction(IMediaController media, MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.next",
        "Skip to the next track of what plays now",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Next(selection.Require());
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.prev {}: the previous track (most apps go back to the start first when a track has played a while).</summary>
public sealed class MediaPreviousAction(IMediaController media, MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.prev",
        "Go back to the previous track of what plays now",
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Previous(selection.Require());
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.seek { "value": seconds }: a place in media.now's track, from its start (media.now's canSeek).</summary>
public sealed class MediaSeekAction(IMediaController media, MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.seek",
        "Go to a place in the track that plays now, in seconds from its start, when media.now's canSeek is true",
        new ActionValue(DataValueType.Number, 0),
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.Seek(selection.Require(), TimeSpan.FromSeconds(value.GetDouble()));
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>
/// media.setSource { "value": id }: the app media.now shows and the media actions control, one of media.now's
/// sources, for every device; "auto": the app that last started playing.
/// </summary>
public sealed class MediaSetSourceAction(MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.setSource",
        "Show and control this app in media.now: the id of one of its sources, or \"auto\" for the one that last started playing",
        new ActionValue(DataValueType.String),
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        selection.Choose(value.GetString()!);
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>media.setVolume { "value": 0–100 }: the own volume of media.now's app (media.now's volume), as in Windows' volume mixer.</summary>
public sealed class MediaSetVolumeAction(IMediaController media, MediaSelection selection) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "media.setVolume",
        "Set the own volume of the app that plays now (media.now's volume), 0 to 100",
        new ActionValue(DataValueType.Number, 0, 100),
        Feature: PlatformFeature.Media);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        media.SetAppVolume(selection.Require(), (int)Math.Round(value.GetDouble()));
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}
