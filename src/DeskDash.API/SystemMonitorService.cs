namespace DeskDash.API
{
    using System.Diagnostics;
    using DeskDash.API.Models;
    using LibreHardwareMonitor.Hardware;

    public class SystemMonitorService : IDisposable
    {
        private readonly Computer? _computer;
        private readonly PerformanceCounter? _cpuCounter;
        private readonly PerformanceCounter? _ramCounter;
        private readonly ILogger<SystemMonitorService> _logger;

        public SystemMonitorService(ILogger<SystemMonitorService> logger)
        {
            _logger = logger;

            try
            {
                // Inicjalizacja LibreHardwareMonitor
                _computer = new Computer
                {
                    IsCpuEnabled = true,
                    IsGpuEnabled = true,
                    IsMemoryEnabled = true,
                    IsMotherboardEnabled = true
                };
                _computer.Open();
                
                // Logowanie dostępnego sprzętu dla diagnostyki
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
                // Performance counters dla CPU i RAM
                _cpuCounter = new PerformanceCounter("Processor", "% Processor Time", "_Total", true);
                _ramCounter = new PerformanceCounter("Memory", "% Committed Bytes In Use", true);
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
        /// Pobiera użycie CPU w procentach (0-100)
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
        /// Pobiera użycie RAM w procentach (0-100)
        /// </summary>
        private float GetRamUsage()
        {
            try
            {
                return _ramCounter?.NextValue() ?? 0f;
            }
            catch (Exception ex)
            {
                _logger.LogWarning($"Error getting RAM usage: {ex.Message}");
                return 0f;
            }
        }

        /// <summary>
        /// Pobiera temperaturę CPU w stopniach Celsjusza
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

                        // Najpierw szukaj Package temperature (najbardziej wiarygodna)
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

                        // Następnie szukaj Core temperature (średnia z rdzeni)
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

                        // Jeśli nie ma Package/Core, zwróć pierwszą dostępną temperaturę CPU
                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Temperature && sensor.Value.HasValue)
                            {
                                _logger.LogDebug($"Using fallback CPU temperature: {sensor.Name} = {sensor.Value}°C");
                                return sensor.Value.Value;
                            }
                        }

                        _logger.LogWarning($"CPU hardware found but no temperature sensors available. Hardware: {hardware.Name}");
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
        /// Pobiera użycie GPU w procentach (0-100)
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

                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Load &&
                                (sensor.Name.Contains("GPU") || sensor.Name.Contains("Core")))
                            {
                                return sensor.Value ?? 0f;
                            }
                        }

                        // Alternatywa - pierwsza dostępna Load
                        foreach (var sensor in hardware.Sensors)
                        {
                            if (sensor.SensorType == SensorType.Load)
                            {
                                return sensor.Value ?? 0f;
                            }
                        }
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
        /// Pobiera temperaturę GPU w stopniach Celsjusza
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

        /// <summary>
        /// Zwraca szczegółowe informacje o wszystkim sprzęcie
        /// </summary>
        public HardwareDetailsDto GetHardwareDetails()
        {
            var details = new HardwareDetailsDto
            {
                Timestamp = DateTime.UtcNow,
                Hardware = new List<HardwareInfoDto>()
            };

            try
            {
                if (_computer == null)
                {
                    _logger.LogWarning("Computer object is null, cannot get hardware details");
                    return details;
                }

                foreach (var hardware in _computer.Hardware)
                {
                    hardware.Update();

                    var hwInfo = new HardwareInfoDto
                    {
                        Name = hardware.Name,
                        Type = hardware.HardwareType.ToString(),
                        Sensors = new List<SensorInfoDto>()
                    };

                    foreach (var sensor in hardware.Sensors)
                    {
                        hwInfo.Sensors.Add(new SensorInfoDto
                        {
                            Name = sensor.Name,
                            Type = sensor.SensorType.ToString(),
                            Value = sensor.Value ?? 0f,
                            Unit = sensor.SensorType == SensorType.Temperature ? "°C" : "%"
                        });
                    }

                    details.Hardware.Add(hwInfo);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error getting hardware details: {ex.Message}");
            }

            return details;
        }

        public void Dispose()
        {
            try
            {
                _computer?.Close();
                _cpuCounter?.Dispose();
                _ramCounter?.Dispose();
                _logger.LogInformation("SystemMonitorService disposed");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error disposing SystemMonitorService: {ex.Message}");
            }
        }
    }
}