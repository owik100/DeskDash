using DeskDash.Core.Data;

namespace DeskDash.Server.Workers;

/// <summary>Writes the current values of the number keys into the <see cref="DataHistory"/> every second.</summary>
public sealed class HistoryWorker : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly DataHistory _history;
    private readonly IDataStore _store;
    private readonly TimeProvider _time;

    public HistoryWorker(DataHistory history, IDataStore store, TimeProvider time)
    {
        _history = history;
        _store = store;
        _time = time;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var timer = new PeriodicTimer(Interval, _time);
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                _history.Sample(_store, _time.GetUtcNow());
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
    }
}
