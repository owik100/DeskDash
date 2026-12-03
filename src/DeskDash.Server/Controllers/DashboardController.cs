using System.Text.Json;
using DeskDash.Server.Models.Dashboard;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Controllers
{
    [ApiController]
    [Route("dashboards")]
    public class DashboardController : ControllerBase
    {
        private readonly ILogger<DashboardController> _logger;
        private readonly string _dashboardsPath;

        public DashboardController(ILogger<DashboardController> logger, IWebHostEnvironment env)
        {
            _logger = logger;
            _dashboardsPath = Path.Combine(env.ContentRootPath, "Dashboards");
        }

        /// <summary>
        /// Gets list of all available dashboards (metadata only).
        /// </summary>
        [HttpGet(Name = "GetDashboards")]
        public IActionResult GetDashboards()
        {
            try
            {
                if (!Directory.Exists(_dashboardsPath))
                {
                    return Ok(Array.Empty<object>());
                }

                var dashboards = new List<object>();
                var files = Directory.GetFiles(_dashboardsPath, "*.json");

                foreach (var file in files)
                {
                    try
                    {
                        var json = System.IO.File.ReadAllText(file);
                        var dashboard = JsonSerializer.Deserialize<DashboardDefinition>(json, DeskDash.Server.Helpers.JsonOptions.Dashboard);

                        if (dashboard != null)
                        {
                            dashboards.Add(new
                            {
                                dashboard.Id,
                                dashboard.Name,
                                dashboard.CreatedAt,
                                dashboard.ModifiedAt
                            });
                        }
                    }
                    catch (JsonException ex)
                    {
                        _logger.LogWarning($"Failed to parse dashboard file {file}: {ex.Message}");
                    }
                }

                return Ok(dashboards);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetDashboards: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving dashboards");
            }
        }

        /// <summary>
        /// Gets a specific dashboard by ID.
        /// </summary>
        /// <param name="id">Dashboard ID</param>
        [HttpGet("{id}", Name = "GetDashboardById")]
        public IActionResult GetDashboardById(string id)
        {
            try
            {
                if (!Directory.Exists(_dashboardsPath))
                {
                    return NotFound($"Dashboard with ID '{id}' not found");
                }

                var files = Directory.GetFiles(_dashboardsPath, "*.json");

                foreach (var file in files)
                {
                    try
                    {
                        var json = System.IO.File.ReadAllText(file);
                        var dashboard = JsonSerializer.Deserialize<DashboardDefinition>(json, DeskDash.Server.Helpers.JsonOptions.Dashboard);

                        if (dashboard != null && dashboard.Id == id)
                        {
                            return Ok(dashboard);
                        }
                    }
                    catch (JsonException ex)
                    {
                        _logger.LogWarning($"Failed to parse dashboard file {file}: {ex.Message}");
                    }
                }

                return NotFound($"Dashboard with ID '{id}' not found");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetDashboardById: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving dashboard");
            }
        }
    }
}
