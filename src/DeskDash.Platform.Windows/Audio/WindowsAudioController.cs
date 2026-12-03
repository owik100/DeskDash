using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;
using NAudio.CoreAudioApi;

namespace DeskDash.Platform.Windows.Audio;

/// <summary>
/// Audio output control through Windows Core Audio (NAudio) and the undocumented IPolicyConfig
/// interface for switching the default device.
/// </summary>
public sealed class WindowsAudioController : IAudioController, IDisposable
{
    /// <summary>HRESULT 0x80070490 (ERROR_NOT_FOUND): well-formed but unknown device id.</summary>
    private const int ElementNotFound = unchecked((int)0x80070490);

    /// <summary>HRESULT 0x80070057 (E_INVALIDARG): malformed device id.</summary>
    private const int InvalidArgument = unchecked((int)0x80070057);

    private readonly MMDeviceEnumerator _enumerator = new();
    private readonly ILogger<WindowsAudioController> _logger;

    public WindowsAudioController(ILogger<WindowsAudioController> logger)
    {
        _logger = logger;
    }

    public IReadOnlyList<AudioDevice> GetOutputDevices()
    {
        string? defaultId;
        using (var defaultDevice = TryGetDefaultDevice())
        {
            defaultId = defaultDevice?.ID;
        }

        var result = new List<AudioDevice>();
        foreach (var device in _enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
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

    public AudioDevice? GetDefaultOutputDevice()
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

        var endpoint = device.AudioEndpointVolume;
        var level = (int)Math.Round(endpoint.MasterVolumeLevelScalar * 100);
        return new AudioVolume(level, endpoint.Mute, device.ID, device.FriendlyName);
    }

    public void SetVolume(int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);

        using var device = RequireDefaultDevice();
        device.AudioEndpointVolume.MasterVolumeLevelScalar = level / 100f;
        _logger.LogInformation("Volume set to {Level}% on {Device}", level, device.FriendlyName);
    }

    public void SetMute(bool muted)
    {
        using var device = RequireDefaultDevice();
        device.AudioEndpointVolume.Mute = muted;
        _logger.LogInformation("Mute set to {Muted} on {Device}", muted, device.FriendlyName);
    }

    public void SetDefaultOutputDevice(string deviceId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(deviceId);

        MMDevice device;
        try
        {
            device = _enumerator.GetDevice(deviceId);
        }
        catch (COMException ex) when (ex.HResult is ElementNotFound or InvalidArgument)
        {
            throw new PlatformException($"Audio device not found: {deviceId}", ex);
        }

        using (device)
        {
            if (device.DataFlow != DataFlow.Render || device.State != DeviceState.Active)
            {
                throw new PlatformException($"Not an active output device: {device.FriendlyName}");
            }

            var policyConfig = new PolicyConfigClient();
            policyConfig.SetDefaultEndpoint(deviceId, Role.Multimedia);
            policyConfig.SetDefaultEndpoint(deviceId, Role.Communications);
            policyConfig.SetDefaultEndpoint(deviceId, Role.Console);
            _logger.LogInformation("Default audio output changed to {Device}", device.FriendlyName);
        }
    }

    public void Dispose() => _enumerator.Dispose();

    private MMDevice? TryGetDefaultDevice() =>
        _enumerator.TryGetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia, out var device) ? device : null;

    private MMDevice RequireDefaultDevice() =>
        TryGetDefaultDevice() ?? throw new PlatformException("No default audio output device");
}
