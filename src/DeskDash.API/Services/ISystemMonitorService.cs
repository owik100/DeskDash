using DeskDash.API.Models;

namespace DeskDash.API.Services
{
    /// <summary>
    /// Interface for system monitoring operations
    /// </summary>
    public interface ISystemMonitorService : IDisposable
    {
        /// <summary>
        /// Gets the current system status including CPU, RAM, GPU usage and temperatures
        /// </summary>
        SystemStatusDto GetSystemStatus();
    }
}
