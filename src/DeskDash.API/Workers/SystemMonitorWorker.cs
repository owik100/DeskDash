using DeskDash.API.Helpers;
using DeskDash.API.Hubs;
using DeskDash.API.Models.Dashboard;
using DeskDash.API.Services;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.API.Workers
{
    public class SystemMonitorWorker : BackgroundService
    {
        private readonly ISystemMonitorService _systemMonitor;
        private readonly IHubContext<SystemHub> _hubContext;
        private readonly IConnectionTracker _connectionTracker;
        private readonly ILogger<SystemMonitorWorker> _logger;
        private readonly TimeSpan _interval = TimeSpan.FromSeconds(1);

        public SystemMonitorWorker(
            ISystemMonitorService systemMonitor,
            IHubContext<SystemHub> hubContext,
            IConnectionTracker connectionTracker,
            ILogger<SystemMonitorWorker> logger)
        {
            _systemMonitor = systemMonitor;
            _hubContext = hubContext;
            _connectionTracker = connectionTracker;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("SystemMonitorWorker started, waiting for clients...");

            while (!stoppingToken.IsCancellationRequested)
            {
                var path = Path.Combine(
                    AppContext.BaseDirectory,
                    "Dashboards",
                    "pc-monitoring.json"
                );
                var json = File.ReadAllText(path);
                var dashboard = System.Text.Json.JsonSerializer.Deserialize<DashboardDefinition>(json, JsonOptions.Dashboard);

                _logger.LogInformation("Loaded dashboard: {Name} with {Count} widgets",
                    dashboard?.Name, dashboard?.Widgets.Count);
                // Czekaj aż ktoś się podłączy
                await _connectionTracker.WaitForConnectionAsync(stoppingToken);

                _logger.LogInformation("Client connected, starting broadcast");

                using var timer = new PeriodicTimer(_interval);

                // Wysyłaj dopóki są klienci
                while (_connectionTracker.ConnectionCount > 0
                       && !stoppingToken.IsCancellationRequested
                       && await timer.WaitForNextTickAsync(stoppingToken))
                {
                    try
                    {
                        var status = _systemMonitor.GetSystemStatus();
                        await _hubContext.Clients.All.SendAsync("ReceiveSystemStatus", status, stoppingToken);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error broadcasting system status");
                    }
                }

                _logger.LogInformation("No clients connected, pausing broadcast");
            }

            _logger.LogInformation("SystemMonitorWorker stopped");
        }
    }
}
