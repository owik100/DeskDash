using DeskDash.Server.Services;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Hubs
{
    public class SystemHub : Hub
    {
        private readonly IConnectionTracker _connectionTracker;
        private readonly ILogger<SystemHub> _logger;

        public SystemHub(IConnectionTracker connectionTracker, ILogger<SystemHub> logger)
        {
            _connectionTracker = connectionTracker;
            _logger = logger;
        }

        public override async Task OnConnectedAsync()
        {
            _connectionTracker.AddConnection();
            _logger.LogInformation("Client connected: {ConnectionId}. Total: {Count}",
                Context.ConnectionId, _connectionTracker.ConnectionCount);
            await base.OnConnectedAsync();
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            _connectionTracker.RemoveConnection();
            _logger.LogInformation("Client disconnected: {ConnectionId}. Total: {Count}",
                Context.ConnectionId, _connectionTracker.ConnectionCount);
            await base.OnDisconnectedAsync(exception);
        }
    }
}
