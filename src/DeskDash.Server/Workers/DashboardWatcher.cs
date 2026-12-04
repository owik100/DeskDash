using DeskDash.Core.Dashboards;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Workers;

/// <summary>
/// Tells every SignalR client "DashboardsChanged" when a dashboard file is added, changed or removed: right away for
/// a save or delete through the admin API, and within about a second for a file edited by hand (the folder is looked
/// at every <see cref="Interval"/>; only time stamps are compared, files are read again only when they changed).
/// </summary>
public sealed class DashboardWatcher : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly DashboardFolder _folder;
    private readonly IHubContext<DeskHub, IDeskClient> _hub;
    private readonly ILogger<DashboardWatcher> _logger;

    public DashboardWatcher(DashboardFolder folder, IHubContext<DeskHub, IDeskClient> hub, ILogger<DashboardWatcher> logger)
    {
        _folder = folder;
        _hub = hub;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _folder.Changed += OnChanged;
        try
        {
            using var timer = new PeriodicTimer(Interval);
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    _folder.All();
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    _logger.LogWarning("Dashboard folder {Path} could not be read: {Message}", _folder.Path, ex.Message);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
        finally
        {
            _folder.Changed -= OnChanged;
        }
    }

    private void OnChanged()
    {
        _logger.LogInformation("Dashboards changed; telling the clients");
        _ = NotifyAsync();
    }

    private async Task NotifyAsync()
    {
        try
        {
            await _hub.Clients.All.DashboardsChanged();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not tell the clients that dashboards changed");
        }
    }
}
