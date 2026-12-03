using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows;

/// <summary>
/// What works on Windows. The CPU temperature (LibreHardwareMonitor, kernel driver) needs administrator
/// rights; GPU load and temperature come from vendor APIs (NVAPI, ADL) and work for a normal user,
/// as do CPU usage, memory and audio.
/// </summary>
public sealed class WindowsPlatformCapabilities : IPlatformCapabilities
{
    private const string NeedsAdmin = "Requires administrator rights (or the sensors extension, planned)";

    public WindowsPlatformCapabilities(bool isElevated)
    {
        IsElevated = isElevated;
    }

    public string Platform => "windows";

    public bool IsElevated { get; }

    public CapabilityStatus GetStatus(PlatformFeature feature) => feature switch
    {
        PlatformFeature.CpuUsage or
        PlatformFeature.RamUsage or
        PlatformFeature.GpuUsage or
        PlatformFeature.GpuTemperature or
        PlatformFeature.AudioVolume or
        PlatformFeature.AudioOutputSwitch => CapabilityStatus.Available,

        PlatformFeature.CpuTemperature => IsElevated ? CapabilityStatus.Available : CapabilityStatus.NeedsSetup(NeedsAdmin),

        _ => CapabilityStatus.Unsupported($"Unknown feature: {feature}"),
    };
}
