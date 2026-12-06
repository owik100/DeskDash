using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// audio.* from <see cref="IAudioController"/>, polled every 500 ms.
/// Polling is enough for "changes show up on the next read"; change notifications come with the phone slider (phase 2).
/// </summary>
public sealed class AudioProvider : IDataProvider
{
    private readonly IAudioController _audio;

    public AudioProvider(IAudioController audio)
    {
        _audio = audio;
    }

    public string Name => "audio";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new("audio.volume", DataValueType.Number, "Volume of the default output device", "%", 0, Feature: PlatformFeature.AudioVolume, SetBy: "audio.setVolume"),
        new("audio.muted", DataValueType.Bool, "Whether the default output device is muted", Feature: PlatformFeature.AudioVolume, SetBy: "audio.setMute"),
        new("audio.device", DataValueType.Object, "Default output device: { id, name }", Feature: PlatformFeature.AudioOutputSwitch, SetBy: "audio.setDefaultDevice", ChoicesKey: "audio.devices"),
        new("audio.devices", DataValueType.List, "Active output devices: [{ id, name }]", Feature: PlatformFeature.AudioOutputSwitch),
    ];

    public TimeSpan Interval => TimeSpan.FromMilliseconds(500);

    public void Collect(IDataStore store)
    {
        var devices = _audio.GetOutputDevices();
        var volume = _audio.GetVolume();
        var defaultDevice = devices.FirstOrDefault(d => d.IsDefault);

        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["audio.volume"] = volume?.Level,
            ["audio.muted"] = volume?.IsMuted,
            ["audio.device"] = defaultDevice is null ? null : Device(defaultDevice),
            ["audio.devices"] = new JsonArray([.. devices.Select(Device)]),
        });
    }

    private static JsonObject Device(AudioDevice device) => new()
    {
        ["id"] = device.Id,
        ["name"] = device.Name,
    };
}
