using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>audio.setVolume { "value": 0-100 }: volume of the default output device. Fractions are rounded.</summary>
public sealed class SetVolumeAction(IAudioController audio) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "audio.setVolume",
        "Set the volume of the default output device",
        new ActionValue(DataValueType.Number, 0, 100),
        Feature: PlatformFeature.AudioVolume);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        audio.SetVolume((int)Math.Round(value.GetDouble(), MidpointRounding.AwayFromZero));
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>audio.setMute { "value": true|false }.</summary>
public sealed class SetMuteAction(IAudioController audio) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "audio.setMute",
        "Mute (true) or unmute (false) the default output device",
        new ActionValue(DataValueType.Bool),
        Feature: PlatformFeature.AudioVolume);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        audio.SetMute(value.GetBoolean());
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>audio.toggleMute {}: mutes when unmuted and the other way round.</summary>
public sealed class ToggleMuteAction(IAudioController audio) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "audio.toggleMute",
        "Mute or unmute the default output device, whichever it is not",
        Feature: PlatformFeature.AudioVolume);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        var volume = audio.GetVolume() ?? throw new PlatformException("No default audio output device");
        audio.SetMute(!volume.IsMuted);
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>audio.setDefaultDevice { "value": "&lt;device id&gt;" }: ids come from audio.devices.</summary>
public sealed class SetDefaultDeviceAction(IAudioController audio) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "audio.setDefaultDevice",
        "Make an output device the default; value is an id from audio.devices",
        new ActionValue(DataValueType.String),
        Feature: PlatformFeature.AudioOutputSwitch);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        audio.SetDefaultOutputDevice(value.GetString()!);
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}
