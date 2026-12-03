using DeskDash.Core.Platform;
using DeskDash.Server.Models;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Controllers
{
    /// <summary>
    /// Old system endpoints. Replaced by /api/data in phase 2.
    /// </summary>
    [ApiController]
    [Route("[controller]")]
    public class SystemController : ControllerBase
    {
        private readonly ISystemMetricsSource _metrics;
        private readonly ILogger<SystemController> _logger;

        public SystemController(ISystemMetricsSource metrics, ILogger<SystemController> logger)
        {
            _metrics = metrics;
            _logger = logger;
        }

        /// <summary>
        /// Gets the current system status (CPU, RAM, GPU, temperature)
        /// </summary>
        [HttpGet("status", Name = "GetSystemStatus")]
        public IActionResult GetSystemStatus() => Run(nameof(GetSystemStatus), status => status);

        /// <summary>
        /// Gets CPU usage only
        /// </summary>
        [HttpGet("cpu", Name = "GetCpuStatus")]
        public IActionResult GetCpuStatus() => Run(nameof(GetCpuStatus), status => new
        {
            usage = status.CpuUsage,
            temperature = status.CpuTemperature,
            unit = "°C",
            timestamp = status.Timestamp,
        });

        /// <summary>
        /// Gets RAM usage only
        /// </summary>
        [HttpGet("ram", Name = "GetRamStatus")]
        public IActionResult GetRamStatus() => Run(nameof(GetRamStatus), status => new
        {
            usage = status.RamUsage,
            unit = "%",
            timestamp = status.Timestamp,
        });

        /// <summary>
        /// Gets GPU status only
        /// </summary>
        [HttpGet("gpu", Name = "GetGpuStatus")]
        public IActionResult GetGpuStatus() => Run(nameof(GetGpuStatus), status => new
        {
            usage = status.GpuUsage,
            temperature = status.GpuTemperature,
            unit = "°C",
            timestamp = status.Timestamp,
        });

        private IActionResult Run(string operation, Func<SystemStatusDto, object> select)
        {
            try
            {
                var status = SystemStatusDto.From(_metrics.Read(), DateTime.UtcNow);
                return Ok(select(status));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "{Operation} failed", operation);
                return StatusCode(StatusCodes.Status500InternalServerError, $"Error in {operation}");
            }
        }
    }
}
