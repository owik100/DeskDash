using DeskDash.Core.Platform;

namespace DeskDash.Server.Models
{
    /// <summary>
    /// PC system status for the old /system endpoints and the ReceiveSystemStatus SignalR message.
    /// Unavailable values are sent as 0. Replaced by data keys in phase 2.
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

        /// <summary>
        /// Maps a metrics sample to the old format: GPU values come from the first adapter that reports them.
        /// </summary>
        public static SystemStatusDto From(SystemMetrics metrics, DateTime timestamp) => new()
        {
            CpuUsage = (float)(metrics.CpuUsage ?? 0),
            CpuTemperature = (float)(metrics.CpuTemperature ?? 0),
            RamUsage = (float)(metrics.RamUsage ?? 0),
            GpuUsage = (float)(metrics.Gpus.FirstOrDefault(g => g.Usage.HasValue)?.Usage ?? 0),
            GpuTemperature = (float)(metrics.Gpus.FirstOrDefault(g => g.Temperature.HasValue)?.Temperature ?? 0),
            Timestamp = timestamp,
        };
    }
}
