using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;

namespace DeskDash.Server.Workers;

/// <summary>
/// Runs a provider of watched keys (the weather, the rates): at once when someone starts watching one, then a look every
/// <see cref="Look"/> at whose time has come. With nobody watching it sleeps and nothing goes out to the internet.
/// </summary>
public sealed class WatchedKeysWorker<TProvider> : BackgroundService
    where TProvider : IWatchedKeys
{
    /// <summary>Short and by the clock, not one long wait: after the PC slept, the data is fetched within this time.</summary>
    public static readonly TimeSpan Look = TimeSpan.FromSeconds(20);

    private readonly TProvider _provider;
    private readonly DemandTracker _demand;
    private readonly ILogger<WatchedKeysWorker<TProvider>> _logger;
    private readonly SemaphoreSlim _wake = new(0, 1);

    public WatchedKeysWorker(TProvider provider, DemandTracker demand, ILogger<WatchedKeysWorker<TProvider>> logger)
    {
        _provider = provider;
        _demand = demand;
        _logger = logger;
    }

    /// <summary>Listening before the server takes requests, so the first subscription is not missed.</summary>
    public override Task StartAsync(CancellationToken cancellationToken)
    {
        _demand.Changed += OnDemandChanged;
        return base.StartAsync(cancellationToken);
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        _demand.Changed -= OnDemandChanged;
        await base.StopAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (true)
            {
                var watched = true;
                try
                {
                    watched = await _provider.RefreshAsync(stoppingToken);
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    _logger.LogError(ex, "{Name}: reading failed", _provider.Name);
                }

                await _wake.WaitAsync(watched ? Look : Timeout.InfiniteTimeSpan, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }

    /// <summary>On the subscriber's thread: what it asks for has a key before the server answers with the current values.</summary>
    private void OnDemandChanged()
    {
        if (!_provider.Follow())
        {
            return;
        }

        try
        {
            _wake.Release();
        }
        catch (SemaphoreFullException)
        {
            // Woken already.
        }
    }
}
