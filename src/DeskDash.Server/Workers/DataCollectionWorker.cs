using DeskDash.Core.Data;

namespace DeskDash.Server.Workers;

/// <summary>
/// Polls every data provider in its own loop, at the provider's interval, and publishes into the data store.
/// The first collection happens right at startup. A provider that throws gets its keys marked stale;
/// they recover with the next successful collection.
/// </summary>
public sealed class DataCollectionWorker : BackgroundService
{
    private readonly IEnumerable<IDataProvider> _providers;
    private readonly IDataStore _store;
    private readonly ILogger<DataCollectionWorker> _logger;

    public DataCollectionWorker(IEnumerable<IDataProvider> providers, IDataStore store, ILogger<DataCollectionWorker> logger)
    {
        _providers = providers;
        _store = store;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        Task.WhenAll(_providers.Select(p => Task.Run(() => RunAsync(p, stoppingToken), stoppingToken)));

    private async Task RunAsync(IDataProvider provider, CancellationToken stoppingToken)
    {
        var failing = false;
        using var timer = new PeriodicTimer(provider.Interval);
        try
        {
            do
            {
                try
                {
                    provider.Collect(_store);
                    if (failing)
                    {
                        failing = false;
                        _logger.LogInformation("Data provider {Provider} recovered", provider.Name);
                    }
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    if (!failing)
                    {
                        failing = true;
                        _logger.LogError(ex, "Data provider {Provider} failed; its keys are stale until it recovers", provider.Name);
                    }

                    _store.MarkStale(provider.Keys.Select(k => k.Key));
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }
}
