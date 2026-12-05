using DeskDash.Core.Dashboards;
using DeskDash.Core.Data;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Workers;

/// <summary>
/// Follows the dashboard files: tells every SignalR client "DashboardsChanged" when a file is added, changed or
/// removed, and gives the data store the widgets' warning and critical levels (<see cref="WidgetLevelsIndex"/>), so
/// values carry the new widget statuses at once. A save or delete through the admin API is seen right away, a file
/// edited by hand within about a second (the folder is looked at every <see cref="Interval"/>; only time stamps are
/// compared, files are read again only when they changed).
/// </summary>
public sealed class DashboardWatcher : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly DashboardFolder _folder;
    private readonly IDataStore _store;
    private readonly IHubContext<DeskHub, IDeskClient> _hub;
    private readonly ILogger<DashboardWatcher> _logger;

    /// <summary>
    /// Applies the levels one at a time: a save through the API and the poll can both see a change, and the one that
    /// applies last must not be the one that read the folder first. Reentrant, since reading the folder inside it can
    /// raise <see cref="DashboardFolder.Changed"/> on the same thread.
    /// </summary>
    private readonly Lock _levelsGate = new();

    public DashboardWatcher(
        DashboardFolder folder,
        IDataStore store,
        IHubContext<DeskHub, IDeskClient> hub,
        ILogger<DashboardWatcher> logger)
    {
        _folder = folder;
        _store = store;
        _hub = hub;
        _logger = logger;
    }

    /// <summary>
    /// Applies the levels before the server takes requests, not on the first tick: ExecuteAsync runs in the
    /// background, and the first values must already carry their widget statuses.
    /// </summary>
    public override Task StartAsync(CancellationToken cancellationToken)
    {
        // Listening first, so a change between the first read and the subscription is not missed.
        _folder.Changed += OnChanged;
        ApplyLevels();
        return base.StartAsync(cancellationToken);
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        try
        {
            await base.StopAsync(cancellationToken);
        }
        finally
        {
            _folder.Changed -= OnChanged;
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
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
    }

    private void OnChanged()
    {
        _logger.LogInformation("Dashboards changed; telling the clients");
        ApplyLevels();
        _ = NotifyAsync();
    }

    private void ApplyLevels()
    {
        try
        {
            lock (_levelsGate)
            {
                _store.SetWidgetLevels(WidgetLevelsIndex.From(_folder.All()));
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // The levels stay as they were; the next look at the folder tries again.
            _logger.LogWarning("Dashboard folder {Path} could not be read for the widget levels: {Message}", _folder.Path, ex.Message);
        }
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
