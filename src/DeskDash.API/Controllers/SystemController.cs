using DeskDash.API.Models;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.API.Controllers
{
    [ApiController]
    [Route("[controller]")]
    public class SystemController : ControllerBase
    {
        private readonly SystemMonitorService _systemMonitor;
        private readonly ILogger<SystemController> _logger;

        public SystemController(SystemMonitorService systemMonitor, ILogger<SystemController> logger)
        {
            _systemMonitor = systemMonitor;
            _logger = logger;
        }

        /// <summary>
        /// Pobiera aktualny status systemu (CPU, RAM, GPU, temperatura)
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
        /// Pobiera szczegółowe informacje o całym sprzęcie
        /// </summary>
        [HttpGet("hardware", Name = "GetHardwareDetails")]
        public IActionResult GetHardwareDetails()
        {
            try
            {
                var details = _systemMonitor.GetHardwareDetails();
                return Ok(details);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetHardwareDetails: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving hardware details");
            }
        }

        /// <summary>
        /// Pobiera tylko użycie CPU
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
        /// Pobiera tylko użycie RAM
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
        /// Pobiera tylko status GPU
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
