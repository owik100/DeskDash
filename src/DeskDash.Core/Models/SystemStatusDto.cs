namespace DeskDash.Core.Models
{
    /// <summary>
    /// PC system status information
    /// </summary>
    public class SystemStatusDto
    {
        /// <summary>
        /// CPU usage in percentage (0-100)
        /// </summary>
        public float CpuUsage { get; set; }

        /// <summary>
        /// CPU temperature in degrees Celsius
        /// </summary>
        public float CpuTemperature { get; set; }

        /// <summary>
        /// RAM usage in percentage (0-100)
        /// </summary>
        public float RamUsage { get; set; }

        /// <summary>
        /// GPU usage in percentage (0-100)
        /// </summary>
        public float GpuUsage { get; set; }

        /// <summary>
        /// GPU temperature in degrees Celsius
        /// </summary>
        public float GpuTemperature { get; set; }

        /// <summary>
        /// Measurement timestamp (UTC)
        /// </summary>
        public DateTime Timestamp { get; set; }
    }
}
