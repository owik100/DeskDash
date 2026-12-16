using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>mic.* from <see cref="IMicrophoneController"/>, polled every 500 ms like the audio output.</summary>
public sealed class MicrophoneProvider : IDataProvider
{
    private readonly IMicrophoneController _mic;

    public MicrophoneProvider(IMicrophoneController mic)
    {
        _mic = mic;
    }

    public string Name => "mic";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new("mic.volume", DataValueType.Number, "Volume of the default microphone", "%", 0, Feature: PlatformFeature.Microphone, SetBy: "mic.setVolume"),
        new("mic.muted", DataValueType.Bool, "Whether the microphone is muted: the default one and the one for calls, when that is another", Feature: PlatformFeature.Microphone, SetBy: "mic.setMute"),
        new("mic.device", DataValueType.Object, "Default microphone: { id, name }", Feature: PlatformFeature.Microphone, SetBy: "mic.setDefaultDevice", ChoicesKey: "mic.devices"),
        new("mic.devices", DataValueType.List, "Active microphones: [{ id, name }]", Feature: PlatformFeature.Microphone),
    ];

    public TimeSpan Interval => TimeSpan.FromMilliseconds(500);

    public void Collect(IDataStore store)
    {
        var devices = _mic.GetInputDevices();
        var volume = _mic.GetVolume();
        var defaultDevice = devices.FirstOrDefault(d => d.IsDefault);

        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["mic.volume"] = volume?.Level,
            ["mic.muted"] = volume?.IsMuted,
            ["mic.device"] = defaultDevice is null ? null : Device(defaultDevice),
            ["mic.devices"] = new JsonArray([.. devices.Select(Device)]),
        });
    }

    private static JsonObject Device(AudioDevice device) => new()
    {
        ["id"] = device.Id,
        ["name"] = device.Name,
    };
}
