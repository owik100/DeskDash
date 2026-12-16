using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;
using NAudio.CoreAudioApi;

namespace DeskDash.Platform.Windows.Audio;

/// <summary>What the messages call the devices of one data flow ("Audio device not found", "No microphone").</summary>
internal sealed record EndpointWords(string Kind, string NotFound, string NoDefault, string NotActive);

/// <summary>
/// The devices of one data flow (output or input) through Windows Core Audio (NAudio): listing them, the default one's
/// volume and mute, and switching the default with the undocumented IPolicyConfig interface. Shared by
/// <see cref="WindowsAudioController"/> and <see cref="WindowsMicrophoneController"/>. With <c>withCalls</c> (the
/// microphone) the volume and mute go to the default for calls too (Windows' "Default Communication Device", which call
/// apps often use) when it is another device, and it reads muted only when both are: never Muted on the phone while
/// the microphone of a call is live.
/// </summary>
internal sealed class CoreAudioEndpoints : IDisposable
{
    /// <summary>HRESULT 0x80070490 (ERROR_NOT_FOUND): well-formed but unknown device id.</summary>
    private const int ElementNotFound = unchecked((int)0x80070490);

    /// <summary>HRESULT 0x80070057 (E_INVALIDARG): malformed device id.</summary>
    private const int InvalidArgument = unchecked((int)0x80070057);

    private readonly MMDeviceEnumerator _enumerator = new();
    private readonly DataFlow _flow;
    private readonly EndpointWords _words;
    private readonly ILogger _logger;
    private readonly bool _withCalls;

    public CoreAudioEndpoints(DataFlow flow, EndpointWords words, ILogger logger, bool withCalls = false)
    {
        _flow = flow;
        _words = words;
        _logger = logger;
        _withCalls = withCalls;
    }

    /// <summary>The devices volume and mute go to: the default, and the default for calls when it is another; each once.</summary>
    internal static IReadOnlyList<string> Targets(string? defaultId, string? callsId) =>
        new[] { defaultId, callsId }.OfType<string>().Distinct().ToList();

    /// <summary>The default's volume, muted only when the default for calls (another device) is muted too.</summary>
    internal static AudioVolume Joined(AudioVolume main, AudioVolume? calls) =>
        calls is null ? main : main with { IsMuted = main.IsMuted && calls.IsMuted };

    public IReadOnlyList<AudioDevice> GetDevices()
    {
        string? defaultId;
        using (var defaultDevice = TryGetDefaultDevice())
        {
            defaultId = defaultDevice?.ID;
        }

        var result = new List<AudioDevice>();
        foreach (var device in _enumerator.EnumerateAudioEndPoints(_flow, DeviceState.Active))
        {
            using (device)
            {
                try
                {
                    result.Add(new AudioDevice(device.ID, device.FriendlyName, device.ID == defaultId));
                }
                catch (COMException ex)
                {
                    // A device can disappear while we enumerate (unplugged headphones); skip it.
                    _logger.LogDebug(ex, "Skipping audio device that could not be read");
                }
            }
        }

        return result;
    }

    public AudioDevice? GetDefaultDevice()
    {
        using var device = TryGetDefaultDevice();
        return device is null ? null : new AudioDevice(device.ID, device.FriendlyName, IsDefault: true);
    }

    public AudioVolume? GetVolume()
    {
        using var device = TryGetDefaultDevice();
        if (device is null)
        {
            return null;
        }

        var main = VolumeOf(device);
        if (!_withCalls)
        {
            return main;
        }

        using var calls = TryGetDefaultDevice(Role.Communications);
        return Joined(main, calls is null || calls.ID == device.ID ? null : VolumeOf(calls));
    }

    public void SetVolume(int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);

        foreach (var device in RequireTargets())
        {
            using (device)
            {
                device.AudioEndpointVolume.MasterVolumeLevelScalar = level / 100f;
                _logger.LogInformation("{Kind} volume set to {Level}% on {Device}", _words.Kind, level, device.FriendlyName);
            }
        }
    }

    public void SetMute(bool muted)
    {
        foreach (var device in RequireTargets())
        {
            using (device)
            {
                device.AudioEndpointVolume.Mute = muted;
                _logger.LogInformation("{Kind} mute set to {Muted} on {Device}", _words.Kind, muted, device.FriendlyName);
            }
        }
    }

    public void SetDefaultDevice(string deviceId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(deviceId);

        MMDevice device;
        try
        {
            device = _enumerator.GetDevice(deviceId);
        }
        catch (COMException ex) when (ex.HResult is ElementNotFound or InvalidArgument)
        {
            throw new PlatformException($"{_words.NotFound}: {deviceId}", ex);
        }

        using (device)
        {
            if (device.DataFlow != _flow || device.State != DeviceState.Active)
            {
                throw new PlatformException($"{_words.NotActive}: {device.FriendlyName}");
            }

            var policyConfig = new PolicyConfigClient();
            policyConfig.SetDefaultEndpoint(deviceId, Role.Multimedia);
            policyConfig.SetDefaultEndpoint(deviceId, Role.Communications);
            policyConfig.SetDefaultEndpoint(deviceId, Role.Console);
            _logger.LogInformation("Default {Kind} changed to {Device}", _words.Kind.ToLowerInvariant(), device.FriendlyName);
        }
    }

    public void Dispose() => _enumerator.Dispose();

    private static AudioVolume VolumeOf(MMDevice device)
    {
        var endpoint = device.AudioEndpointVolume;
        var level = (int)Math.Round(endpoint.MasterVolumeLevelScalar * 100);
        return new AudioVolume(level, endpoint.Mute, device.ID, device.FriendlyName);
    }

    private MMDevice? TryGetDefaultDevice(Role role = Role.Multimedia) =>
        _enumerator.TryGetDefaultAudioEndpoint(_flow, role, out var device) ? device : null;

    /// <summary>The devices a volume or mute goes to (see <see cref="Targets"/>); the caller disposes them.</summary>
    private List<MMDevice> RequireTargets()
    {
        var main = TryGetDefaultDevice() ?? throw new PlatformException(_words.NoDefault);
        var devices = new List<MMDevice> { main };
        if (_withCalls && TryGetDefaultDevice(Role.Communications) is { } calls)
        {
            if (Targets(main.ID, calls.ID).Count > 1)
            {
                devices.Add(calls);
            }
            else
            {
                calls.Dispose();
            }
        }

        return devices;
    }
}
