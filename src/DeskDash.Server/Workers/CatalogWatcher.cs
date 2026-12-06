using System.Text;
using DeskDash.Core.Catalog;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Workers;

/// <summary>
/// Tells every SignalR client "CatalogChanged" when the state of a key or action changes, e.g. the CPU temperature
/// once the LibreHardwareMonitor app is started (needsSetup → available), so the phone and the editor read the
/// catalog again. The catalog is looked at every <see cref="Interval"/>.
/// </summary>
public sealed class CatalogWatcher : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly CatalogService _catalog;
    private readonly IHubContext<DeskHub, IDeskClient> _hub;
    private readonly ILogger<CatalogWatcher> _logger;
    private string _last = "";

    public CatalogWatcher(CatalogService catalog, IHubContext<DeskHub, IDeskClient> hub, ILogger<CatalogWatcher> logger)
    {
        _catalog = catalog;
        _hub = hub;
        _logger = logger;
    }

    public override Task StartAsync(CancellationToken cancellationToken)
    {
        _last = Snapshot(_catalog);
        return base.StartAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var timer = new PeriodicTimer(Interval);
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                var now = Snapshot(_catalog);
                if (now == _last) continue;
                _last = now;
                _logger.LogInformation("Catalog changed; telling the clients");
                try
                {
                    await _hub.Clients.All.CatalogChanged();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not tell the clients that the catalog changed");
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }

    /// <summary>The keys and actions with their states, reasons and steps, as one text to compare.</summary>
    public static string Snapshot(CatalogService catalog)
    {
        var text = new StringBuilder();
        foreach (var key in catalog.GetKeys())
        {
            Append(text, key.Info.Key, key.Status);
        }

        foreach (var action in catalog.GetActions())
        {
            Append(text, action.Info.Id, action.Status);
        }

        return text.ToString();
    }

    private static void Append(StringBuilder text, string id, Core.Platform.CapabilityStatus status) =>
        text.Append(id).Append('|').Append(status.State).Append('|').Append(status.Reason)
            .Append('|').AppendJoin('\u001f', status.Steps ?? []).Append('\n');
}
