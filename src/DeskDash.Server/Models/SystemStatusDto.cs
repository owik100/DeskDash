using DeskDash.Core.Data;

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
        /// Builds the old format from the current values in the data store.
        /// GPU values come from the first adapter that reports them.
        /// </summary>
        public static SystemStatusDto From(IDataStore store, DateTime timestamp) => new()
        {
            CpuUsage = Number(store, "cpu.usage"),
            CpuTemperature = Number(store, "cpu.temp"),
            RamUsage = Number(store, "ram.usage"),
            GpuUsage = FirstGpu(store, "usage"),
            GpuTemperature = FirstGpu(store, "temp"),
            Timestamp = timestamp,
        };

        private static float FirstGpu(IDataStore store, string metric)
        {
            for (var i = 0; store.GetInfo($"gpu.{i}.{metric}") is not null; i++)
            {
                if (store.Get($"gpu.{i}.{metric}")?.Value is not null)
                {
                    return Number(store, $"gpu.{i}.{metric}");
                }
            }

            return 0;
        }

        private static float Number(IDataStore store, string key) =>
            store.Get(key)?.Value is { } value ? (float)value.GetValue<double>() : 0;
    }
}
