using System.Diagnostics;
using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using LibreHardwareMonitor.Hardware;
using Microsoft.Extensions.Logging;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// System metrics on Windows:
/// CPU usage from the "% Processor Time" performance counter, memory from GlobalMemoryStatusEx
/// (same numbers as Task Manager), GPU load and temperatures from LibreHardwareMonitor
/// (temperatures need administrator rights).
/// </summary>
public sealed partial class WindowsSystemMetricsSource : ISystemMetricsSource, IDisposable
{
    private readonly ILogger<WindowsSystemMetricsSource> _logger;
    private readonly Computer? _computer;
    private readonly PerformanceCounter? _cpuCounter;

    // LibreHardwareMonitor and PerformanceCounter are not thread-safe.
    private readonly Lock _gate = new();

    private bool _cpuTemperatureMissingLogged;

    public WindowsSystemMetricsSource(ILogger<WindowsSystemMetricsSource> logger)
    {
        _logger = logger;

        try
        {
            _computer = new Computer
            {
                IsCpuEnabled = true,
                IsGpuEnabled = true,
                IsMemoryEnabled = true,
                IsMotherboardEnabled = true,
            };
            _computer.Open();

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

        try
        {
            _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total", readOnly: true);
            _cpuCounter.NextValue(); // The first call always returns 0.
        }
        catch (Exception ex)
        {
            _cpuCounter = null;
            _logger.LogError(ex, "CPU performance counter failed to initialize; CPU usage will be unavailable");
        }
    }

    public SystemMetrics Read()
    {
        lock (_gate)
        {
            var (ramUsage, ramUsed, ramTotal) = ReadMemory();
            var cpu = FindHardware(HardwareType.Cpu).FirstOrDefault();
            cpu?.Update();

            return new SystemMetrics(
                CpuUsage: ReadCpuUsage(),
                CpuTemperature: cpu is null ? null : ReadCpuTemperature(cpu),
                RamUsage: ramUsage,
                RamUsedBytes: ramUsed,
                RamTotalBytes: ramTotal,
                Gpus: ReadGpus());
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _computer?.Close();
            _cpuCounter?.Dispose();
        }
    }

    private double? ReadCpuUsage()
    {
        if (_cpuCounter is null)
        {
            return null;
        }

        try
        {
            return _cpuCounter.NextValue();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not read CPU usage");
            return null;
        }
    }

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

    /// <summary>
    /// CPU temperature: "Package" sensor, else the average of "Core" sensors, else any temperature sensor.
    /// </summary>
    private double? ReadCpuTemperature(IHardware cpu)
    {
        var temperatures = cpu.Sensors
            .Where(s => s.SensorType == SensorType.Temperature && s.Value.HasValue)
            .ToList();

        var package = temperatures.FirstOrDefault(s => s.Name.Contains("Package", StringComparison.OrdinalIgnoreCase));
        if (package is not null)
        {
            return package.Value;
        }

        var cores = temperatures.Where(s => s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase)).ToList();
        if (cores.Count > 0)
        {
            return cores.Average(s => s.Value!.Value);
        }

        if (temperatures.Count > 0)
        {
            return temperatures[0].Value;
        }

        if (!_cpuTemperatureMissingLogged)
        {
            _cpuTemperatureMissingLogged = true;
            _logger.LogWarning("No CPU temperature sensor found on {Cpu} (administrator rights required)", cpu.Name);
        }

        return null;
    }

    private List<GpuMetrics> ReadGpus()
    {
        var gpus = new List<GpuMetrics>();
        var index = 0;
        foreach (var gpu in FindHardware(HardwareType.GpuNvidia, HardwareType.GpuAmd, HardwareType.GpuIntel))
        {
            try
            {
                gpu.Update();
                gpus.Add(new GpuMetrics(index, gpu.Name, ReadGpuUsage(gpu), ReadGpuTemperature(gpu)));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not read GPU {Name}", gpu.Name);
                gpus.Add(new GpuMetrics(index, gpu.Name, null, null));
            }

            index++;
        }

        return gpus;
    }

    /// <summary>
    /// GPU load sensor priority: "D3D 3D" (what Task Manager shows) > "GPU Core" > any "3D" > any "Core" > first load sensor.
    /// </summary>
    private static double? ReadGpuUsage(IHardware gpu)
    {
        var loads = gpu.Sensors.Where(s => s.SensorType == SensorType.Load && s.Value.HasValue).ToList();

        var sensor =
            loads.FirstOrDefault(s => s.Name.Equals("D3D 3D", StringComparison.OrdinalIgnoreCase)) ??
            loads.FirstOrDefault(s => s.Name.Equals("GPU Core", StringComparison.OrdinalIgnoreCase)) ??
            loads.FirstOrDefault(s => s.Name.Contains("3D", StringComparison.OrdinalIgnoreCase)) ??
            loads.FirstOrDefault(s => s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase)) ??
            loads.FirstOrDefault();

        return sensor?.Value;
    }

    /// <summary>GPU temperature: "GPU Core" sensor, else the first temperature sensor.</summary>
    private static double? ReadGpuTemperature(IHardware gpu)
    {
        var temperatures = gpu.Sensors.Where(s => s.SensorType == SensorType.Temperature && s.Value.HasValue).ToList();
        var sensor =
            temperatures.FirstOrDefault(s => s.Name.Equals("GPU Core", StringComparison.OrdinalIgnoreCase)) ??
            temperatures.FirstOrDefault();

        return sensor?.Value;
    }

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
