using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>In-memory audio output: three devices, volume and mute that can be changed like the real ones.</summary>
public sealed class FakeAudioController : IAudioController
{
    private readonly Lock _gate = new();
    private readonly List<(string Id, string Name)> _devices =
    [
        ("fake-speakers", "Speakers (Fake Audio)"),
        ("fake-headphones", "Headphones (Fake Audio)"),
        ("fake-hdmi", "Monitor (Fake HDMI)"),
    ];

    private string? _defaultId = "fake-speakers";
    private int _level = 40;
    private bool _muted;

    public IReadOnlyList<AudioDevice> GetOutputDevices()
    {
        lock (_gate)
        {
            return _devices.Select(d => new AudioDevice(d.Id, d.Name, d.Id == _defaultId)).ToList();
        }
    }

    public AudioDevice? GetDefaultOutputDevice()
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
            var device = GetDefaultOutputDevice();
            return device is null ? null : new AudioVolume(_level, _muted, device.Id, device.Name);
        }
    }

    public void SetVolume(int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);
        lock (_gate)
        {
            RequireDefault();
            _level = level;
        }
    }

    public void SetMute(bool muted)
    {
        lock (_gate)
        {
            RequireDefault();
            _muted = muted;
        }
    }

    public void SetDefaultOutputDevice(string deviceId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(deviceId);
        lock (_gate)
        {
            if (!_devices.Exists(d => d.Id == deviceId))
            {
                throw new PlatformException($"Audio device not found: {deviceId}");
            }

            _defaultId = deviceId;
        }
    }

    /// <summary>Simulates unplugging every device (no default output).</summary>
    public void RemoveDefaultDevice()
    {
        lock (_gate)
        {
            _defaultId = null;
        }
    }

    private void RequireDefault()
    {
        if (_defaultId is null)
        {
            throw new PlatformException("No default audio output device");
        }
    }
}
