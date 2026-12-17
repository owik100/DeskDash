using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;

namespace DeskDash.Platform.Windows;

/// <summary>
/// What works on Windows. GPU load and temperature come from vendor APIs (NVAPI, ADL) and work for a normal
/// user, as do CPU usage, memory and audio; but only for the cards found, and the temperature only where a card has
/// a sensor (most Intel graphics don't). Audio needs an output device and the microphone an input device, which can come
/// and go (headphones, a headset), so they are checked each time. The CPU temperature needs the LibreHardwareMonitor kernel driver, so administrator rights: those
/// of the LibreHardwareMonitor app, read through its web server (the setup steps lead there), or the server's own when
/// someone starts it so (read then, never suggested). The app can be started and closed while the server runs, so the
/// state is checked each time.
/// </summary>
public sealed class WindowsPlatformCapabilities : IPlatformCapabilities
{
    private readonly LhmWebSensors? _webSensors;
    private readonly IReadOnlyList<GpuSupport>? _gpus;
    private readonly IBatterySource? _battery;
    private readonly DeviceLook _audioLook;
    private readonly DeviceLook _microphoneLook;

    /// <param name="webSensors">The LibreHardwareMonitor web server (its address may be null: turned off in the settings).</param>
    /// <param name="gpus">What the graphics cards found can report; null: not known, taken as available.</param>
    /// <param name="audio">Where to look for an output device; null: not checked, taken as available.</param>
    /// <param name="battery">The battery, to tell whether there is one; null: not checked, taken as available.</param>
    /// <param name="microphone">Where to look for a microphone; null: not checked, taken as available.</param>
    public WindowsPlatformCapabilities(
        bool isElevated,
        LhmWebSensors? webSensors = null,
        IReadOnlyList<GpuSupport>? gpus = null,
        IAudioController? audio = null,
        IBatterySource? battery = null,
        IMicrophoneController? microphone = null)
    {
        _battery = battery;
        IsElevated = isElevated;
        _webSensors = webSensors;
        _gpus = gpus;
        _audioLook = new DeviceLook(audio is null ? null : () => audio.GetDefaultOutputDevice() is not null, CapabilityStatus.NeedsSetup(
            "No audio output device",
            ["Connect speakers or headphones, or turn on an output in Windows: Settings → System → Sound."]));
        _microphoneLook = new DeviceLook(microphone is null ? null : () => microphone.GetDefaultInputDevice() is not null, CapabilityStatus.NeedsSetup(
            "No microphone",
            ["Connect a microphone or a headset, or turn on an input in Windows: Settings → System → Sound."]));
    }

    public string Platform => "windows";

    public bool IsElevated { get; }

    public CapabilityStatus GetStatus(PlatformFeature feature) => feature switch
    {
        PlatformFeature.CpuUsage or
        PlatformFeature.RamUsage or
        PlatformFeature.Network or
        PlatformFeature.Disks or

        // Windows 10 2004 and later (the server's minimum) all have the media sessions; nothing playing is a value (null).
        PlatformFeature.Media => CapabilityStatus.Available,

        PlatformFeature.GpuUsage => Gpu(g => g.Usage, "No graphics card here reports its usage"),
        PlatformFeature.GpuTemperature => Gpu(g => g.Temperature, "No graphics card here has a temperature sensor DeskDash can read"),
        PlatformFeature.GpuMemory => Gpu(g => g.Memory, "No graphics card here has video memory of its own DeskDash can read"),
        PlatformFeature.GpuPower => Gpu(g => g.Power, "No graphics card here reports its power draw"),
        PlatformFeature.GpuFan => Gpu(g => g.Fan, "No graphics card here reports its fan"),

        PlatformFeature.AudioVolume or
        PlatformFeature.AudioOutputSwitch => _audioLook.Status(),

        PlatformFeature.Microphone => _microphoneLook.Status(),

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

    /// <summary>
    /// Whether there is a default device of one kind (an output, a microphone), looked at no more than once a second: the
    /// catalog asks once for each of its keys and actions, every second.
    /// </summary>
    /// <param name="hasDevice">The look; null: not checked, taken as available.</param>
    /// <param name="missing">The status without a device.</param>
    private sealed class DeviceLook(Func<bool>? hasDevice, CapabilityStatus missing)
    {
        private const long ReuseMilliseconds = 1000;

        /// <summary>The last look and when it was made (Environment.TickCount64), swapped whole.</summary>
        private Look? _last;

        private sealed record Look(CapabilityStatus Status, long At);

        public CapabilityStatus Status()
        {
            var now = Environment.TickCount64;
            if (_last is { } look && now - look.At < ReuseMilliseconds)
            {
                return look.Status;
            }

            var status = LookNow();
            _last = new Look(status, now);
            return status;
        }

        private CapabilityStatus LookNow()
        {
            try
            {
                return hasDevice is null || hasDevice() ? CapabilityStatus.Available : missing;
            }
            catch (COMException)
            {
                // The device changed while being read; the next look will tell. Actions report their own errors.
                return CapabilityStatus.Available;
            }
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
