using DeskDash.Core.Platform;
using DeskDash.Server.Hubs;
using DeskDash.Server.Models;
using DeskDash.Server.Services;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Workers
{
    public class SystemMonitorWorker : BackgroundService
    {
        private readonly ISystemMetricsSource _metrics;
        private readonly IHubContext<SystemHub> _hubContext;
        private readonly IConnectionTracker _connectionTracker;
        private readonly ILogger<SystemMonitorWorker> _logger;
        private readonly TimeSpan _interval = TimeSpan.FromSeconds(1);

        public SystemMonitorWorker(
            ISystemMetricsSource metrics,
            IHubContext<SystemHub> hubContext,
            IConnectionTracker connectionTracker,
            ILogger<SystemMonitorWorker> logger)
        {
            _metrics = metrics;
            _hubContext = hubContext;
            _connectionTracker = connectionTracker;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("SystemMonitorWorker started, waiting for clients...");

            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    // Wait until at least one client is connected.
                    await _connectionTracker.WaitForConnectionAsync(stoppingToken);

                    _logger.LogInformation("Client connected, starting broadcast");

                    using var timer = new PeriodicTimer(_interval);

                    // Broadcast while clients are connected.
                    while (_connectionTracker.ConnectionCount > 0
                           && await timer.WaitForNextTickAsync(stoppingToken))
                    {
                        try
                        {
                            var status = SystemStatusDto.From(_metrics.Read(), DateTime.UtcNow);
                            await _hubContext.Clients.All.SendAsync("ReceiveSystemStatus", status, stoppingToken);
                        }
                        catch (Exception ex) when (ex is not OperationCanceledException)
                        {
                            _logger.LogError(ex, "Error broadcasting system status");
                        }
                    }

                    _logger.LogInformation("No clients connected, pausing broadcast");
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Normal shutdown.
            }

            _logger.LogInformation("SystemMonitorWorker stopped");
        }
    }
}
