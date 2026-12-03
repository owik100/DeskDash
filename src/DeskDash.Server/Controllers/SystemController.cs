using DeskDash.Core.Services;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Controllers
{
    [ApiController]
    [Route("[controller]")]
    public class SystemController : ControllerBase
    {
        private readonly ISystemMonitorService _systemMonitor;
        private readonly ILogger<SystemController> _logger;

        public SystemController(ISystemMonitorService systemMonitor, ILogger<SystemController> logger)
        {
            _systemMonitor = systemMonitor;
            _logger = logger;
        }

        /// <summary>
        /// Gets the current system status (CPU, RAM, GPU, temperature)
        /// </summary>
        [HttpGet("status", Name = "GetSystemStatus")]
        public IActionResult GetSystemStatus()
        {
            try
            {
                var status = _systemMonitor.GetSystemStatus();
                return Ok(status);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetSystemStatus: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving system status");
            }
        }

        /// <summary>
        /// Gets CPU usage only
        /// </summary>
        [HttpGet("cpu", Name = "GetCpuStatus")]
        public IActionResult GetCpuStatus()
        {
            try
            {
                var status = _systemMonitor.GetSystemStatus();
                return Ok(new
                {
                    usage = status.CpuUsage,
                    temperature = status.CpuTemperature,
                    unit = "°C",
                    timestamp = status.Timestamp
                });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetCpuStatus: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving CPU status");
            }
        }

        /// <summary>
        /// Gets RAM usage only
        /// </summary>
        [HttpGet("ram", Name = "GetRamStatus")]
        public IActionResult GetRamStatus()
        {
            try
            {
                var status = _systemMonitor.GetSystemStatus();
                return Ok(new
                {
                    usage = status.RamUsage,
                    unit = "%",
                    timestamp = status.Timestamp
                });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetRamStatus: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving RAM status");
            }
        }

        /// <summary>
        /// Gets GPU status only
        /// </summary>
        [HttpGet("gpu", Name = "GetGpuStatus")]
        public IActionResult GetGpuStatus()
        {
            try
            {
                var status = _systemMonitor.GetSystemStatus();
                return Ok(new
                {
                    usage = status.GpuUsage,
                    temperature = status.GpuTemperature,
                    unit = "°C",
                    timestamp = status.Timestamp
                });
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetGpuStatus: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving GPU status");
            }
        }
    }   
}
