using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;

namespace DeskDash.Platform.Windows;

/// <summary>
/// What works on Windows. GPU load and temperature come from vendor APIs (NVAPI, ADL) and work for a normal
/// user, as do CPU usage, memory and audio. The CPU temperature needs the LibreHardwareMonitor kernel driver,
/// so administrator rights: either the server's own, or those of the LibreHardwareMonitor app, read through
/// its web server. That one can be started and closed while the server runs, so the state is checked each time.
/// </summary>
public sealed class WindowsPlatformCapabilities : IPlatformCapabilities
{
    private readonly LhmWebSensors? _webSensors;

    /// <param name="webSensors">The LibreHardwareMonitor web server (its address may be null: turned off in the settings).</param>
    public WindowsPlatformCapabilities(bool isElevated, LhmWebSensors? webSensors = null)
    {
        IsElevated = isElevated;
        _webSensors = webSensors;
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

        PlatformFeature.CpuTemperature => IsElevated || _webSensors?.HasCpuTemperature == true
            ? CapabilityStatus.Available
            : CapabilityStatus.NeedsSetup(CpuTemperatureSetup(), CpuTemperatureSteps()),

        _ => CapabilityStatus.Unsupported($"Unknown feature: {feature}"),
    };

    private string CpuTemperatureSetup() => _webSensors?.DataUrl is not { } url
        ? "Requires administrator rights, or the LibreHardwareMonitor web server address in the settings"
        : "Run DeskDash as administrator, or start the LibreHardwareMonitor app with its web server " +
          $"(Options → Remote Web Server → Run, port {url.Port})";

    /// <summary>How to get the CPU temperature: DeskDash as administrator first, else the LibreHardwareMonitor app.</summary>
    private IReadOnlyList<string> CpuTemperatureSteps()
    {
        var port = _webSensors?.DataUrl?.Port ?? LhmWebSensors.DefaultDataUrl.Port;
        return
        [
            "Run DeskDash as administrator: that is enough, the steps below are not needed.",
            "Or, to keep DeskDash without administrator rights, use LibreHardwareMonitor. Download it: " +
                "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases",
            "Start it as administrator (right-click → Run as administrator): it needs that to read the CPU sensors.",
            $"In LibreHardwareMonitor: Options → Remote Web Server → Run (port {port}).",
            "To keep it running: Options → Run On Windows Startup, and Start Minimized.",
            _webSensors?.DataUrl is null
                ? $"In DeskDash Settings → CPU temperature, press Default (http://localhost:{port}/data.json) and save."
                : $"DeskDash reads it from {_webSensors.DataUrl} (Settings → CPU temperature); the temperature shows within a second.",
        ];
    }
}
