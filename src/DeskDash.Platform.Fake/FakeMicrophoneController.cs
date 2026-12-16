using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// In-memory microphones: two devices, each with its own volume and mute (as Windows keeps them), changed like the
/// real ones.
/// </summary>
public sealed class FakeMicrophoneController : IMicrophoneController
{
    private readonly Lock _gate = new();
    private readonly List<(string Id, string Name)> _devices =
    [
        ("fake-mic", "Microphone (Fake Audio)"),
        ("fake-headset", "Headset Microphone (Fake USB)"),
    ];

    private readonly Dictionary<string, (int Level, bool Muted)> _state = new()
    {
        ["fake-mic"] = (70, false),
        ["fake-headset"] = (80, false),
    };

    private string? _defaultId = "fake-mic";

    public IReadOnlyList<AudioDevice> GetInputDevices()
    {
        lock (_gate)
        {
            return _devices.Select(d => new AudioDevice(d.Id, d.Name, d.Id == _defaultId)).ToList();
        }
    }

    public AudioDevice? GetDefaultInputDevice()
    {
        lock (_gate)
        {
            return _devices.Where(d => d.Id == _defaultId).Select(d => new AudioDevice(d.Id, d.Name, true)).FirstOrDefault();
        }
    }

    public AudioVolume? GetVolume()
    {
        lock (_gate)
        {
            var device = GetDefaultInputDevice();
            if (device is null)
            {
                return null;
            }

            var (level, muted) = _state[device.Id];
            return new AudioVolume(level, muted, device.Id, device.Name);
        }
    }

    public void SetVolume(int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);
        lock (_gate)
        {
            var id = RequireDefault();
            _state[id] = _state[id] with { Level = level };
        }
    }

    public void SetMute(bool muted)
    {
        lock (_gate)
        {
            var id = RequireDefault();
            _state[id] = _state[id] with { Muted = muted };
        }
    }

    public void SetDefaultInputDevice(string deviceId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(deviceId);
        lock (_gate)
        {
            if (!_devices.Exists(d => d.Id == deviceId))
            {
                throw new PlatformException($"Microphone not found: {deviceId}");
            }

            _defaultId = deviceId;
        }
    }

    /// <summary>Simulates unplugging every microphone (no default input).</summary>
    public void RemoveDefaultDevice()
    {
        lock (_gate)
        {
            _defaultId = null;
        }
    }

    private string RequireDefault() => _defaultId ?? throw new PlatformException("No microphone");
}
