namespace DeskDash.Platform.Windows.Hardware
{
    using System.Diagnostics;
    using System.Runtime.InteropServices;
    using DeskDash.Core.Models;
    using DeskDash.Core.Services;
    using LibreHardwareMonitor.Hardware;
    using Microsoft.Extensions.Logging;

    public class SystemMonitorService : ISystemMonitorService
    {
        private readonly Computer? _computer;
        private readonly PerformanceCounter? _cpuCounter;
        private readonly ILogger<SystemMonitorService> _logger;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        private class MEMORYSTATUSEX
        {
            public uint dwLength;
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;

            public MEMORYSTATUSEX()
            {
                dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            }
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GlobalMemoryStatusEx([In, Out] MEMORYSTATUSEX lpBuffer);

        public SystemMonitorService(ILogger<SystemMonitorService> logger)
        {
            _logger = logger;

            try
            {
                // Initialize LibreHardwareMonitor
                _computer = new Computer
                {
                    IsCpuEnabled = true,
                    IsGpuEnabled = true,
                    IsMemoryEnabled = true,
                    IsMotherboardEnabled = true
                };
                _computer.Open();

                // Log available hardware for diagnostics
                int hardwareCount = _computer.Hardware.Count;
                _logger.LogInformation($"LibreHardwareMonitor initialized successfully. Found {hardwareCount} hardware devices.");

                foreach (var hw in _computer.Hardware)
                {
                    _logger.LogDebug($"Hardware: {hw.Name} (Type: {hw.HardwareType})");
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error initializing LibreHardwareMonitor: {ex.Message}\nStack trace: {ex.StackTrace}");
                _logger.LogWarning("LibreHardwareMonitor may require administrator privileges to access hardware sensors.");
            }

            try
            {
                // Performance counter for CPU
                _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total", true);

                // First call to NextValue() always returns 0 - "warming up" the counter
                _cpuCounter.NextValue();
                _logger.LogInformation("Performance counters initialized and warmed up");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error initializing Performance Counters: {ex.Message}");
            }
        }

        public SystemStatusDto GetSystemStatus()
        {
            try
            {
                var status = new SystemStatusDto
                {
                    CpuUsage = GetCpuUsage(),
                    RamUsage = GetRamUsage(),
                    CpuTemperature = GetCpuTemperature(),
                    GpuUsage = GetGpuUsage(),
                    GpuTemperature = GetGpuTemperature(),
                    Timestamp = DateTime.UtcNow
                };

                return status;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error getting system status: {ex.Message}");
                return new SystemStatusDto { Timestamp = DateTime.UtcNow };
            }
        }

        /// <summary>
        /// Gets CPU usage in percentage (0-100)
        /// </summary>
        private float GetCpuUsage()
        {
            try
            {
                return _cpuCounter?.NextValue() ?? 0f;
            }
            catch (Exception ex)
            {
                _logger.LogWarning($"Error getting CPU usage: {ex.Message}");
                return 0f;
            }
        }

        /// <summary>
        /// Gets RAM usage in percentage (0-100)
        /// Uses Windows API GlobalMemoryStatusEx - exactly like Task Manager
        /// </summary>
        private float GetRamUsage()
        {
            try
            {
                var memStatus = new MEMORYSTATUSEX();
                if (GlobalMemoryStatusEx(memStatus))
                {
                    return memStatus.dwMemoryLoad;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning($"Error getting RAM usage: {ex.Message}");
            }

            return 0f;
        }

        /// <summary>
        /// Gets CPU temperature in degrees Celsius
        /// </summary>
        private float GetCpuTemperature()
        {
            try
            {
                if (_computer == null)
                {
                    _logger.LogWarning("Computer object is null, cannot get CPU temperature");
                    return 0f;
                }

                foreach (var hardware in _computer.Hardware)
                {
                    if (hardware.HardwareType == HardwareType.Cpu)
                    {
                        hardware.Update();

                        // First look for Package temperature (most reliable)
                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature &&
                                sensor.Value.HasValue &&
                                (sensor.Name.Contains("Package", StringComparison.OrdinalIgnoreCase) ||
                                 sensor.Name.Contains("CPU Package", StringComparison.OrdinalIgnoreCase)))
                            {
                                _logger.LogDebug($"Found CPU Package temperature: {sensor.Name} = {sensor.Value}°C");
                                return sensor.Value.Value;
                            }
                        }

                        // Then look for Core temperature (average from cores)
                        float totalTemp = 0f;
                        int coreCount = 0;
                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature &&
                                sensor.Value.HasValue &&
                                (sensor.Name.Contains("Core", StringComparison.OrdinalIgnoreCase) ||
                                 sensor.Name.Contains("CPU Core", StringComparison.OrdinalIgnoreCase)))
                            {
                                totalTemp += sensor.Value.Value;
                                coreCount++;
                                _logger.LogDebug($"Found CPU Core temperature: {sensor.Name} = {sensor.Value}°C");
                            }
                        }

                        if (coreCount > 0)
                        {
                            float avgTemp = totalTemp / coreCount;
                            _logger.LogDebug($"Calculated average CPU Core temperature: {avgTemp}°C from {coreCount} cores");
                            return avgTemp;
                        }

                        // If Package/Core not available, return the first available CPU temperature
                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature && sensor.Value.HasValue)
                            {
                                _logger.LogDebug($"Using fallback CPU temperature: {sensor.Name} = {sensor.Value}°C");
                                return sensor.Value.Value;
                            }
                        }

                        //_logger.LogWarning($"CPU hardware found but no temperature sensors available. Hardware: {hardware.Name}");
                    }
                }

                _logger.LogWarning("No CPU hardware found in LibreHardwareMonitor");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error getting CPU temperature: {ex.Message}\nStack trace: {ex.StackTrace}");
            }

            return 0f;
        }

        /// <summary>
        /// Gets GPU usage in percentage (0-100)
        /// Sensor priority: D3D 3D > GPU Core > first Load with "3D" > first Load with "Core" > first Load
        /// </summary>
        private float GetGpuUsage()
        {
            try
            {
                if (_computer == null)
                {
                    return 0f;
                }

                foreach (var hardware in _computer.Hardware)
                {
                    if (hardware.HardwareType == HardwareType.GpuNvidia ||
                        hardware.HardwareType == HardwareType.GpuAmd ||
                        hardware.HardwareType == HardwareType.GpuIntel)
                    {
                        hardware.Update();

                        var loadSensors = hardware.Sensors
                            .Where(s => s.SensorType == SensorType.Load && s.Value.HasValue)
                            .ToList();

                        // Priority 1: D3D 3D (Windows WDDM - like Task Manager)
                        var d3d3d = loadSensors.FirstOrDefault(s =>
                            s.Name.Equals("D3D 3D", StringComparison.OrdinalIgnoreCase));
                        if (d3d3d != null) return d3d3d.Value!.Value;

                        // Priority 2: GPU Core (NVIDIA/AMD)
                        var gpuCore = loadSensors.FirstOrDefault(s =>
                            s.Name.Equals("GPU Core", StringComparison.OrdinalIgnoreCase));
                        if (gpuCore != null) return gpuCore.Value!.Value;

                        // Priority 3: Anything with "3D" in the name
                        var any3d = loadSensors.FirstOrDefault(s =>
                            s.Name.Contains("3D", StringComparison.OrdinalIgnoreCase));
                        if (any3d != null) return any3d.Value!.Value;

                        // Priority 4: Anything with "Core" in the name
                        var anyCore = loadSensors.FirstOrDefault(s =>
                            s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase));
                        if (anyCore != null) return anyCore.Value!.Value;

                        // Priority 5: First available Load sensor
                        var firstLoad = loadSensors.FirstOrDefault();
                        if (firstLoad != null) return firstLoad.Value!.Value;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning($"Error getting GPU usage: {ex.Message}");
            }

            return 0f;
        }

        /// <summary>
        /// Gets GPU temperature in degrees Celsius
        /// </summary>
        private float GetGpuTemperature()
        {
            try
            {
                if (_computer == null)
                {
                    return 0f;
                }

                foreach (var hardware in _computer.Hardware)
                {
                    if (hardware.HardwareType == HardwareType.GpuNvidia ||
                        hardware.HardwareType == HardwareType.GpuAmd ||
                        hardware.HardwareType == HardwareType.GpuIntel)
                    {
                        hardware.Update();

                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature)
                            {
                                return sensor.Value ?? 0f;
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning($"Error getting GPU temperature: {ex.Message}");
            }

            return 0f;
        }

        public void Dispose()
        {
            try
            {
                _computer?.Close();
                _cpuCounter?.Dispose();
                _logger.LogInformation("SystemMonitorService disposed");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error disposing SystemMonitorService: {ex.Message}");
            }
        }
    }
}
