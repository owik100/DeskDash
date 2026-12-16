using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;

namespace DeskDash.Platform.Windows;

/// <summary>
/// What works on Windows. GPU load and temperature come from vendor APIs (NVAPI, ADL) and work for a normal
/// user, as do CPU usage, memory and audio; but only for the cards found, and the temperature only where a card has
/// a sensor (most Intel graphics don't). Audio needs an output device, which can come and go (headphones), so it is
/// checked each time. The CPU temperature needs the LibreHardwareMonitor kernel driver, so administrator rights: those
/// of the LibreHardwareMonitor app, read through its web server (the setup steps lead there), or the server's own when
/// someone starts it so (read then, never suggested). The app can be started and closed while the server runs, so the
/// state is checked each time.
/// </summary>
public sealed class WindowsPlatformCapabilities : IPlatformCapabilities
{
    private readonly LhmWebSensors? _webSensors;
    private readonly IReadOnlyList<GpuSupport>? _gpus;
    private readonly IAudioController? _audio;
    private readonly IBatterySource? _battery;

    /// <summary>The last audio look and when it was made (Environment.TickCount64), swapped whole.</summary>
    private AudioLook? _audioLook;

    /// <param name="webSensors">The LibreHardwareMonitor web server (its address may be null: turned off in the settings).</param>
    /// <param name="gpus">What the graphics cards found can report; null: not known, taken as available.</param>
    /// <param name="audio">Where to look for an output device; null: not checked, taken as available.</param>
    /// <param name="battery">The battery, to tell whether there is one; null: not checked, taken as available.</param>
    public WindowsPlatformCapabilities(
        bool isElevated,
        LhmWebSensors? webSensors = null,
        IReadOnlyList<GpuSupport>? gpus = null,
        IAudioController? audio = null,
        IBatterySource? battery = null)
    {
        _battery = battery;
        IsElevated = isElevated;
        _webSensors = webSensors;
        _gpus = gpus;
        _audio = audio;
    }

    public string Platform => "windows";

    public bool IsElevated { get; }

    public CapabilityStatus GetStatus(PlatformFeature feature) => feature switch
    {
        PlatformFeature.CpuUsage or
        PlatformFeature.RamUsage or
        PlatformFeature.Network or
        PlatformFeature.Disks => CapabilityStatus.Available,

        PlatformFeature.GpuUsage => Gpu(g => g.Usage, "No graphics card here reports its usage"),
        PlatformFeature.GpuTemperature => Gpu(g => g.Temperature, "No graphics card here has a temperature sensor DeskDash can read"),
        PlatformFeature.GpuMemory => Gpu(g => g.Memory, "No graphics card here has video memory of its own DeskDash can read"),
        PlatformFeature.GpuPower => Gpu(g => g.Power, "No graphics card here reports its power draw"),
        PlatformFeature.GpuFan => Gpu(g => g.Fan, "No graphics card here reports its fan"),

        PlatformFeature.AudioVolume or
        PlatformFeature.AudioOutputSwitch => Audio(),

        PlatformFeature.CpuTemperature => IsElevated || _webSensors?.HasCpuTemperature == true
            ? CapabilityStatus.Available
            : CapabilityStatus.NeedsSetup(LhmSetup(), LhmSteps()),

        // Read the same way as the temperature, so it needs the same setup; set up but without a power sensor: unsupported.
        PlatformFeature.CpuPower => IsElevated || _webSensors?.HasCpuPower == true ? CapabilityStatus.Available
            : _webSensors?.HasCpuTemperature == true ? CapabilityStatus.Unsupported("LibreHardwareMonitor reports no power for this CPU")
            : CapabilityStatus.NeedsSetup(LhmSetup(), LhmSteps()),

        // Only the app reads the motherboard's fan chip, even when DeskDash runs as administrator.
        PlatformFeature.CpuFan => (_webSensors?.CpuFanState ?? CpuFanState.NoAnswer) switch
        {
            CpuFanState.Chosen => CapabilityStatus.Available,
            CpuFanState.NoFans => CapabilityStatus.Unsupported("LibreHardwareMonitor reports no fans on this motherboard"),
            CpuFanState.NotChosen => CapabilityStatus.NeedsSetup(
                "Choose which fan is the CPU's: LibreHardwareMonitor gives the motherboard's fans no names that tell",
                [
                    "Pick it in a CPU fan widget's Source tab, or in Settings → Data sources → CPU fan.",
                    "To be sure it is the CPU's: under load (a game, a build) the CPU fan speeds up with the CPU temperature, while a case fan barely changes.",
                ]),
            CpuFanState.ChosenMissing => CapabilityStatus.NeedsSetup(
                $"The chosen CPU fan ({_webSensors!.CpuFanId}) is no longer reported by LibreHardwareMonitor: choose it again",
                ["Pick it in a CPU fan widget's Source tab, or in Settings → Data sources → CPU fan."]),
            _ => CapabilityStatus.NeedsSetup(LhmSetup(), LhmSteps()),
        },

        PlatformFeature.Battery => _battery is null || _battery.Read() is not null
            ? CapabilityStatus.Available
            : CapabilityStatus.Unsupported("This computer has no battery"),

        _ => CapabilityStatus.Unsupported($"Unknown feature: {feature}"),
    };

    private CapabilityStatus Gpu(Func<GpuSupport, bool> reports, string noneReports) =>
        _gpus is null ? CapabilityStatus.Available
        : _gpus.Count == 0 ? CapabilityStatus.Unsupported("No graphics card found")
        : _gpus.Any(reports) ? CapabilityStatus.Available
        : CapabilityStatus.Unsupported(noneReports);

    /// <summary>How long an audio look is reused: the catalog asks once for each audio key and action, every second.</summary>
    private const long AudioLookMilliseconds = 1000;

    private sealed record AudioLook(CapabilityStatus Status, long At);

    private CapabilityStatus Audio()
    {
        var now = Environment.TickCount64;
        if (_audioLook is { } look && now - look.At < AudioLookMilliseconds)
        {
            return look.Status;
        }

        var status = LookAtAudio();
        _audioLook = new AudioLook(status, now);
        return status;
    }

    private CapabilityStatus LookAtAudio()
    {
        try
        {
            return _audio is null || _audio.GetDefaultOutputDevice() is not null
                ? CapabilityStatus.Available
                : CapabilityStatus.NeedsSetup("No audio output device",
                [
                    "Connect speakers or headphones, or turn on an output in Windows: Settings → System → Sound.",
                ]);
        }
        catch (COMException)
        {
            // The device changed while being read; the next look will tell. Actions report their own errors.
            return CapabilityStatus.Available;
        }
    }

    /// <summary>
    /// What is missing for what the LibreHardwareMonitor app gives (CPU temperature, power, fan). Running DeskDash as
    /// administrator is not suggested: it gives less than the app (no fans) and would trust settings any program can edit.
    /// </summary>
    private string LhmSetup() => _webSensors?.DataUrl is not { } url
        ? "Requires the LibreHardwareMonitor web server address in the settings"
        : $"Start the LibreHardwareMonitor app with its web server (Options → Remote Web Server → Run, port {url.Port})";

    /// <summary>How to set up the LibreHardwareMonitor app and its web server.</summary>
    private IReadOnlyList<string> LhmSteps()
    {
        var port = _webSensors?.DataUrl?.Port ?? LhmWebSensors.DefaultDataUrl.Port;
        return
        [
            "Download LibreHardwareMonitor: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases",
            "Start it as administrator (right-click → Run as administrator): it needs that to read the CPU sensors.",
            $"In LibreHardwareMonitor: Options → Remote Web Server → Run (port {port}).",
            "To keep it running: Options → Run On Windows Startup, and Start Minimized.",
            _webSensors?.DataUrl is null
                ? $"In DeskDash Settings → Data sources → CPU temperature and power, press Default (http://localhost:{port}/data.json) and save."
                : $"DeskDash reads it from {_webSensors.DataUrl} (Settings → Data sources); the readings show within a second.",
        ];
    }
}
