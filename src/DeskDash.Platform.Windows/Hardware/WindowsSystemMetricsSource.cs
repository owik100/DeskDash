using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using LibreHardwareMonitor.Hardware;
using Microsoft.Extensions.Logging;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// System metrics on Windows:
/// CPU usage from the "% Processor Time" performance counter (<see cref="PdhQuery"/>), memory from GlobalMemoryStatusEx
/// (same numbers as Task Manager).
/// GPUs of any vendor: the list from Windows (<see cref="GpuAdapters"/>), usage from the GPU performance
/// counters (<see cref="GpuEngineCounters"/>, as in Task Manager), temperature from LibreHardwareMonitor for
/// the cards it knows (NVIDIA, AMD). If Windows can't list them or the counters are off, the GPUs and their
/// usage come from LibreHardwareMonitor alone.
/// The CPU temperature comes from LibreHardwareMonitor in this process when the server has administrator
/// rights, otherwise from the web server of the LibreHardwareMonitor app (<see cref="LhmWebSensors"/>).
/// </summary>
public sealed partial class WindowsSystemMetricsSource : ISystemMetricsSource, IDisposable
{
    private readonly ILogger<WindowsSystemMetricsSource> _logger;
    private readonly LhmWebSensors? _webSensors;
    private readonly Computer? _computer;
    private readonly PdhQuery? _cpuCounter;
    private readonly GpuEngineCounters? _gpuCounters;
    private readonly GpuEngineCounters? _gpuMemoryCounters;
    private readonly List<GpuSlot> _gpus;

    // LibreHardwareMonitor is not thread-safe.
    private readonly Lock _gate = new();

    private bool _cpuTemperatureMissingLogged;
    private bool _disposed;

    /// <param name="webSensors">Where to get the CPU temperature without administrator rights; null: nowhere.</param>
    public WindowsSystemMetricsSource(ILogger<WindowsSystemMetricsSource> logger, LhmWebSensors? webSensors = null)
    {
        _logger = logger;
        _webSensors = webSensors;
        var adapters = ListAdapters();

        try
        {
            // Only what is read from it: memory comes from Windows, and the motherboard's sensors need administrator rights.
            // The CPU after the GPUs: when it knows an Intel CPU while it looks for GPUs, it also loads Intel's compute
            // driver, about 45 MB, which for an integrated GPU gives nothing but its power. An Intel card needs it.
            _computer = new Computer { IsGpuEnabled = true, IsCpuEnabled = GpuAdapters.NeedIntelDriver(adapters) };
            _computer.Open();
            _computer.IsCpuEnabled = true;

            _logger.LogInformation("LibreHardwareMonitor initialized, {Count} hardware devices", _computer.Hardware.Count);
            foreach (var hardware in _computer.Hardware)
            {
                _logger.LogDebug("Hardware: {Name} ({Type})", hardware.Name, hardware.HardwareType);
            }
        }
        catch (Exception ex)
        {
            _computer = null;
            _logger.LogError(ex, "LibreHardwareMonitor failed to initialize; GPU and temperatures will be unavailable");
        }

        _cpuCounter = PdhQuery.TryOpen(@"\Processor(_Total)\% Processor Time");
        if (_cpuCounter is null)
        {
            _logger.LogError("The CPU performance counter is not available; CPU usage will be unavailable");
        }

        _gpuCounters = GpuEngineCounters.TryOpen();
        if (_gpuCounters is null)
        {
            _logger.LogWarning("GPU performance counters are not available; GPU usage comes from LibreHardwareMonitor where it can");
        }

        _gpuMemoryCounters = GpuEngineCounters.TryOpen(GpuEngineCounters.DedicatedMemoryPath);
        if (_gpuMemoryCounters is null)
        {
            _logger.LogWarning("GPU memory performance counters are not available; video memory will be unavailable");
        }

        _gpus = FindGpus(adapters).Select(WithSensors).ToList();
        foreach (var (gpu, index) in _gpus.Select((g, i) => (g, i)))
        {
            _logger.LogInformation(
                "GPU {Index}: {Name} (usage: {UsageSource}, temperature: {TemperatureSource}, memory: {MemorySource}, power: {PowerSource}, fan: {FanSource})",
                index,
                gpu.Name,
                gpu.Luid is not null && _gpuCounters is not null ? "Windows counters" : gpu.HasUsage ? "LibreHardwareMonitor" : "none",
                gpu.HasTemperature ? "LibreHardwareMonitor" : "none",
                gpu.HasMemory ? $"Windows counters, {gpu.DedicatedMemory / (1024 * 1024)} MB" : "none",
                gpu.HasPower ? "LibreHardwareMonitor" : "none",
                gpu.HasFanRpm || gpu.HasFanPercent ? "LibreHardwareMonitor" : "none");
        }
    }

    /// <summary>
    /// A GPU as reported in gpu.N: its adapter in Windows and the same card in LibreHardwareMonitor, if found, and what
    /// it can report at all.
    /// </summary>
    private sealed record GpuSlot(string Name, long? Luid, IHardware? Lhm, ulong DedicatedMemory = 0)
    {
        public bool HasUsage { get; init; }

        public bool HasTemperature { get; init; }

        public bool HasPower { get; init; }

        public bool HasFanRpm { get; init; }

        public bool HasFanPercent { get; init; }

        /// <summary>Why it has no video memory keys; null when it has them.</summary>
        public string? NoMemoryReason { get; init; }

        public bool HasMemory => NoMemoryReason is null;
    }

    /// <summary>What each GPU can report, in gpu.N order: the platform's capabilities come from it.</summary>
    public IReadOnlyList<GpuSupport> Gpus => _gpus.Select(g => new GpuSupport(g.Name, g.HasUsage, g.HasTemperature, g.HasMemory, g.HasPower, g.HasFanRpm || g.HasFanPercent)).ToList();

    public SystemMetrics Read()
    {
        lock (_gate)
        {
            var (ramUsage, ramUsed, ramTotal) = ReadMemory();
            var cpu = FindHardware(HardwareType.Cpu).FirstOrDefault();
            cpu?.Update();
            var cpuTemperature = cpu is null ? null : SensorSelection.CpuTemperature(Readings(cpu, SensorType.Temperature));

            return new SystemMetrics(
                CpuUsage: ReadCpuUsage(),
                CpuTemperature: ReadCpuTemperature(cpuTemperature),
                RamUsage: ramUsage,
                RamUsedBytes: ramUsed,
                RamTotalBytes: ramTotal,
                Gpus: ReadGpus(),
                // Without administrator rights the power sensors here read 0 W, not nothing: they count only where the
                // driver works, which the temperature shows; otherwise from the app's web server.
                CpuPower: cpuTemperature is not null && cpu is not null
                    ? SensorSelection.CpuPower(Readings(cpu, SensorType.Power))
                    : _webSensors?.GetCpuPower(),
                // Only the app reads the motherboard's fan chip.
                CpuFan: _webSensors?.GetCpuFan());
        }
    }

    /// <summary>Safe to call twice: the container disposes it once for each of its two registrations.</summary>
    public void Dispose()
    {
        lock (_gate)
        {
            if (_disposed)
            {
                return;
            }

            _disposed = true;
            _computer?.Close();
            _cpuCounter?.Dispose();
            _gpuCounters?.Dispose();
            _gpuMemoryCounters?.Dispose();
        }
    }

    private double? ReadCpuUsage() =>
        _cpuCounter?.Collect() == true && _cpuCounter.Value(0) is { } usage ? Math.Clamp(usage, 0, 100) : null;

    private (double? Usage, long? Used, long? Total) ReadMemory()
    {
        var status = new MemoryStatusEx { Length = (uint)Marshal.SizeOf<MemoryStatusEx>() };
        if (!GlobalMemoryStatusEx(ref status))
        {
            _logger.LogWarning("GlobalMemoryStatusEx failed with error {Error}", Marshal.GetLastPInvokeError());
            return (null, null, null);
        }

        var total = (long)status.TotalPhys;
        return (status.MemoryLoad, total - (long)status.AvailPhys, total);
    }

    /// <param name="inProcess">The temperature from LibreHardwareMonitor in this process: null without administrator rights.</param>
    private double? ReadCpuTemperature(double? inProcess)
    {
        if (inProcess is not null)
        {
            return inProcess;
        }

        if (!_cpuTemperatureMissingLogged)
        {
            _cpuTemperatureMissingLogged = true;
            _logger.LogInformation(
                "No CPU temperature from LibreHardwareMonitor in this process (it needs administrator rights){Fallback}",
                _webSensors?.DataUrl is { } url ? $"; using the LibreHardwareMonitor web server at {url}" : "");
        }

        return _webSensors?.GetCpuTemperature();
    }

    /// <summary>The GPUs Windows reports; empty when it can't list them.</summary>
    private List<GpuAdapter> ListAdapters()
    {
        try
        {
            return GpuAdapters.Order(GpuAdapters.Enumerate());
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not list the graphics adapters from Windows; using LibreHardwareMonitor's");
            return [];
        }
    }

    /// <summary>
    /// The GPUs Windows reports, each paired with the same card in LibreHardwareMonitor (for its temperature).
    /// Only LibreHardwareMonitor's GPUs when Windows can't list them.
    /// </summary>
    private List<GpuSlot> FindGpus(List<GpuAdapter> adapters)
    {
        var lhm = FindHardware(HardwareType.GpuNvidia, HardwareType.GpuAmd, HardwareType.GpuIntel).ToList();

        if (adapters.Count == 0)
        {
            var reason = GpuAdapters.NoMemoryReason(null, _gpuMemoryCounters is not null);
            return lhm.Select(h => new GpuSlot(h.Name, null, h) { NoMemoryReason = reason }).ToList();
        }

        var match = GpuAdapters.Match(adapters, lhm.Select(h => new LhmGpu(h.Name, VendorOf(h.HardwareType))).ToList());
        return adapters
            .Select((a, i) => new GpuSlot(a.Name, a.Luid, match[i] is { } g ? lhm[g] : null, a.DedicatedMemory)
            {
                NoMemoryReason = GpuAdapters.NoMemoryReason(a, _gpuMemoryCounters is not null),
            })
            .ToList();
    }

    /// <summary>
    /// Usage from the Windows counters or a load sensor; temperature, power and fan from their sensors, if the card has
    /// them.
    /// </summary>
    private GpuSlot WithSensors(GpuSlot gpu)
    {
        bool load = false, temperature = false;
        GpuSensorSupport cooling = default;
        if (gpu.Lhm is { } lhm)
        {
            try
            {
                lhm.Update();
                // Twice: some cards give their readings only from the second sample on.
                lhm.Update();
                load = lhm.Sensors.Any(s => s.SensorType == SensorType.Load);
                temperature = lhm.Sensors.Any(s => s.SensorType == SensorType.Temperature);
                cooling = SensorSelection.GpuSupport(lhm.Sensors.Select(s => (s.SensorType, s.Value.HasValue)));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not read GPU {Name} from LibreHardwareMonitor", gpu.Name);
            }
        }

        return gpu with
        {
            HasUsage = (gpu.Luid is not null && _gpuCounters is not null) || load,
            HasTemperature = temperature,
            HasPower = cooling.Power,
            HasFanRpm = cooling.FanRpm,
            HasFanPercent = cooling.FanPercent,
        };
    }

    private List<GpuMetrics> ReadGpus()
    {
        var usageByLuid = _gpuCounters?.Read();
        var memoryByLuid = _gpuMemoryCounters?.ReadDedicatedMemory();
        var gpus = new List<GpuMetrics>(_gpus.Count);
        for (var index = 0; index < _gpus.Count; index++)
        {
            var gpu = _gpus[index];
            double? usage = gpu.Luid is { } luid && usageByLuid is not null
                ? usageByLuid.GetValueOrDefault(luid) // not in the counters: no process uses it
                : null;
            double? temperature = null, power = null, fanRpm = null, fanPercent = null;

            if (gpu.Lhm is { } lhm)
            {
                try
                {
                    lhm.Update();
                    temperature = SensorSelection.GpuTemperature(Readings(lhm, SensorType.Temperature));
                    power = gpu.HasPower ? SensorSelection.GpuPower(Readings(lhm, SensorType.Power)) : null;
                    fanRpm = gpu.HasFanRpm ? SensorSelection.GpuFan(Readings(lhm, SensorType.Fan)) : null;
                    fanPercent = gpu.HasFanPercent ? SensorSelection.GpuFan(Readings(lhm, SensorType.Control)) : null;
                    if (usage is null)
                    {
                        usage = SensorSelection.GpuUsage(Readings(lhm, SensorType.Load));
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not read GPU {Name} from LibreHardwareMonitor", gpu.Name);
                }
            }

            // A card's own memory counter is there while the card is: missing only when the reading failed.
            long? memoryUsed = gpu.HasMemory && gpu.Luid is { } id && memoryByLuid?.TryGetValue(id, out var bytes) == true ? (long)bytes : null;
            gpus.Add(new GpuMetrics(index, gpu.Name, usage, temperature, gpu.HasUsage, gpu.HasTemperature,
                MemoryUsedBytes: memoryUsed,
                MemoryTotalBytes: gpu.HasMemory ? (long)gpu.DedicatedMemory : null,
                HasMemory: gpu.HasMemory,
                NoMemoryReason: gpu.NoMemoryReason,
                PowerWatts: power,
                HasPower: gpu.HasPower,
                FanRpm: fanRpm,
                HasFanRpm: gpu.HasFanRpm,
                FanPercent: fanPercent,
                HasFanPercent: gpu.HasFanPercent));
        }

        return gpus;
    }

    private static uint VendorOf(HardwareType type) => type switch
    {
        HardwareType.GpuNvidia => GpuAdapter.VendorNvidia,
        HardwareType.GpuAmd => GpuAdapter.VendorAmd,
        HardwareType.GpuIntel => GpuAdapter.VendorIntel,
        _ => 0,
    };

    private static List<SensorReading> Readings(IHardware hardware, SensorType type) =>
        hardware.Sensors
            .Where(s => s.SensorType == type && s.Value.HasValue)
            .Select(s => new SensorReading(s.Name, s.Value!.Value))
            .ToList();

    private IEnumerable<IHardware> FindHardware(params HardwareType[] types) =>
        _computer?.Hardware.Where(h => types.Contains(h.HardwareType)) ?? [];

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatusEx
    {
        public uint Length;
        public uint MemoryLoad;
        public ulong TotalPhys;
        public ulong AvailPhys;
        public ulong TotalPageFile;
        public ulong AvailPageFile;
        public ulong TotalVirtual;
        public ulong AvailVirtual;
        public ulong AvailExtendedVirtual;
    }

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GlobalMemoryStatusEx(ref MemoryStatusEx buffer);
}
