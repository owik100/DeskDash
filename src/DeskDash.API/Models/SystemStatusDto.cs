namespace DeskDash.API.Models
{
    /// <summary>
    /// Status systemu - główne informacje
    /// </summary>
    public class SystemStatusDto
    {
        /// <summary>
        /// Użycie CPU w procentach (0-100)
        /// </summary>
        public float CpuUsage { get; set; }

        /// <summary>
        /// Użycie RAM w procentach (0-100)
        /// </summary>
        public float RamUsage { get; set; }

        /// <summary>
        /// Temperatura CPU w stopniach Celsjusza
        /// </summary>
        public float CpuTemperature { get; set; }

        /// <summary>
        /// Użycie GPU w procentach (0-100)
        /// </summary>
        public float GpuUsage { get; set; }

        /// <summary>
        /// Temperatura GPU w stopniach Celsjusza
        /// </summary>
        public float GpuTemperature { get; set; }

        /// <summary>
        /// Timestamp pomiaru (UTC)
        /// </summary>
        public DateTime Timestamp { get; set; }
    }

    /// <summary>
    /// Szczegółowe informacje o sprzęcie
    /// </summary>
    public class HardwareDetailsDto
    {
        public DateTime Timestamp { get; set; }
        public List<HardwareInfoDto> Hardware { get; set; } = new();
    }

    /// <summary>
    /// Informacje o urządzeniu sprzętowym
    /// </summary>
    public class HardwareInfoDto
    {
        public string Name { get; set; }
        public string Type { get; set; }
        public List<SensorInfoDto> Sensors { get; set; } = new();
    }

    /// <summary>
    /// Informacje o czujniku
    /// </summary>
    public class SensorInfoDto
    {
        public string Name { get; set; }
        public string Type { get; set; }
        public float Value { get; set; }
        public string Unit { get; set; }
    }
}
