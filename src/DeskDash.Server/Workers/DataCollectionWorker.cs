using System.Diagnostics;
using DeskDash.Core.Data;
using DeskDash.Core.Subscriptions;

namespace DeskDash.Server.Workers;

/// <summary>
/// Runs every data provider in its own loop, at the provider's interval, and publishes into the data store.
/// <list type="bullet">
/// <item>A provider with at least one <see cref="DataCost.Cheap"/> key runs all the time, starting right at startup.</item>
/// <item>A provider with only <see cref="DataCost.OnDemand"/> keys runs only while <see cref="DemandTracker"/> says someone
/// watches one of its keys. It wakes as soon as demand appears; when demand ends, its keys are marked stale
/// and it sleeps without using any CPU.</item>
/// <item>A provider that throws gets its keys marked stale; they recover with the next successful collection.</item>
/// </list>
/// </summary>
public sealed class DataCollectionWorker : BackgroundService
{
    private readonly IEnumerable<IDataProvider> _providers;
    private readonly IDataStore _store;
    private readonly DemandTracker _demand;
    private readonly ILogger<DataCollectionWorker> _logger;

    public DataCollectionWorker(IEnumerable<IDataProvider> providers, IDataStore store, DemandTracker demand, ILogger<DataCollectionWorker> logger)
    {
        _providers = providers;
        _store = store;
        _demand = demand;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var runners = _providers.Select(p => new ProviderRunner(p, _store, _demand, _logger)).ToList();
        void OnDemandChanged()
        {
            foreach (var runner in runners)
            {
                runner.WakeIfIdle();
            }
        }

        _demand.Changed += OnDemandChanged;
        try
        {
            await Task.WhenAll(runners.Select(r => Task.Run(() => r.RunAsync(stoppingToken), stoppingToken)));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
        finally
        {
            _demand.Changed -= OnDemandChanged;
        }
    }

    private sealed class ProviderRunner(IDataProvider provider, IDataStore store, DemandTracker demand, ILogger logger)
    {
        private readonly bool _alwaysOn = provider.Keys.Any(k => k.Cost == DataCost.Cheap);
        private readonly List<string> _keys = provider.Keys.Select(k => k.Key).ToList();
        private readonly SemaphoreSlim _wake = new(0, 1);
        private volatile bool _active;
        private bool _failing;

        /// <summary>Lets a sleeping on-demand provider check the demand now instead of waiting.</summary>
        public void WakeIfIdle()
        {
            if (!_active && _wake.CurrentCount == 0)
            {
                try
                {
                    _wake.Release();
                }
                catch (SemaphoreFullException)
                {
                    // Another thread woke it first.
                }
            }
        }

        public async Task RunAsync(CancellationToken stoppingToken)
        {
            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    var started = Stopwatch.GetTimestamp();
                    var wanted = _alwaysOn || demand.IsDemanded(_keys);
                    if (wanted)
                    {
                        if (!_active && !_alwaysOn)
                        {
                            logger.LogInformation("Data provider {Provider} started: its keys are in demand", provider.Name);
                        }

                        _active = true;
                        Collect();
                    }
                    else if (_active)
                    {
                        _active = false;

                        // Demand that arrived while _active was still true did not wake us: look once more before sleeping.
                        if (demand.IsDemanded(_keys))
                        {
                            continue;
                        }

                        store.MarkStale(_keys);
                        logger.LogInformation("Data provider {Provider} stopped: nobody watches its keys", provider.Name);
                    }

                    // Active: next tick at a steady rate. Idle: sleep until demand appears.
                    var wait = _active ? provider.Interval - Stopwatch.GetElapsedTime(started) : Timeout.InfiniteTimeSpan;
                    if (wait != Timeout.InfiniteTimeSpan && wait < TimeSpan.Zero)
                    {
                        wait = TimeSpan.Zero;
                    }

                    await _wake.WaitAsync(wait, stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Normal shutdown.
            }
        }

        private void Collect()
        {
            try
            {
                provider.Collect(store);
                if (_failing)
                {
                    _failing = false;
                    logger.LogInformation("Data provider {Provider} recovered", provider.Name);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                if (!_failing)
                {
                    _failing = true;
                    logger.LogError(ex, "Data provider {Provider} failed; its keys are stale until it recovers", provider.Name);
                }

                store.MarkStale(_keys);
            }
        }
    }
}
