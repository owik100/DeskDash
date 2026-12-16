using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>mic.setVolume { "value": 0-100 }: volume of the default microphone. Fractions are rounded.</summary>
public sealed class MicSetVolumeAction(IMicrophoneController mic) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "mic.setVolume",
        "Set the volume of the default microphone",
        new ActionValue(DataValueType.Number, 0, 100),
        Feature: PlatformFeature.Microphone);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        mic.SetVolume((int)Math.Round(value.GetDouble(), MidpointRounding.AwayFromZero));
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>mic.setMute { "value": true|false }.</summary>
public sealed class MicSetMuteAction(IMicrophoneController mic) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "mic.setMute",
        "Mute (true) or unmute (false) the default microphone",
        new ActionValue(DataValueType.Bool),
        Feature: PlatformFeature.Microphone);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        mic.SetMute(value.GetBoolean());
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>mic.toggleMute {}: mutes when unmuted and the other way round.</summary>
public sealed class MicToggleMuteAction(IMicrophoneController mic) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "mic.toggleMute",
        "Mute or unmute the default microphone, whichever it is not",
        Feature: PlatformFeature.Microphone);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        var volume = mic.GetVolume() ?? throw new PlatformException("No microphone");
        mic.SetMute(!volume.IsMuted);
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}

/// <summary>mic.setDefaultDevice { "value": "&lt;device id&gt;" }: ids come from mic.devices.</summary>
public sealed class MicSetDefaultDeviceAction(IMicrophoneController mic) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "mic.setDefaultDevice",
        "Make a microphone the default; value is an id from mic.devices",
        new ActionValue(DataValueType.String),
        Feature: PlatformFeature.Microphone);

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        mic.SetDefaultInputDevice(value.GetString()!);
        return ValueTask.FromResult(ActionOutcome.Success);
    }
}
