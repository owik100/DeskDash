using DeskDash.Core.Data;
using DeskDash.Core.Subscriptions;
using DeskDash.Server.Api;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>
/// Sends data to SignalR clients. Collects the keys that changed in the data store and, every
/// <see cref="BatchInterval"/>, sends each client only the changed keys it subscribed to, in one message.
/// <para>
/// Sends go out one at a time (full states after a subscription and batches alike), so a client never
/// gets an older value of a key after a newer one.
/// </para>
/// </summary>
public sealed class SignalRBroadcaster : BackgroundService
{
    /// <summary>How long changes are collected before they are sent: several values in one message instead of many.</summary>
    public static readonly TimeSpan BatchInterval = TimeSpan.FromMilliseconds(250);

    // Subscriptions in the DemandTracker are per client id; SignalR clients use this prefix, other transports their own.
    private const string ClientPrefix = "signalr:";

    private readonly IHubContext<DeskHub, IDeskClient> _hub;
    private readonly IDataStore _store;
    private readonly DataHistory _history;
    private readonly DemandTracker _demand;
    private readonly TimeProvider _time;
    private readonly ILogger<SignalRBroadcaster> _logger;
    private readonly SemaphoreSlim _sending = new(1, 1);
    private readonly Lock _pendingGate = new();
    private HashSet<string> _pending = new(StringComparer.Ordinal);

    public SignalRBroadcaster(
        IHubContext<DeskHub, IDeskClient> hub,
        IDataStore store,
        DataHistory history,
        DemandTracker demand,
        TimeProvider time,
        ILogger<SignalRBroadcaster> logger)
    {
        _hub = hub;
        _store = store;
        _history = history;
        _demand = demand;
        _time = time;
        _logger = logger;
        _store.Changed += OnChanged;
    }

    /// <summary>The id under which a SignalR connection's subscriptions are kept in the <see cref="DemandTracker"/>.</summary>
    public static string ClientId(string connectionId) => ClientPrefix + connectionId;

    /// <summary>
    /// Sends one connection the current values of the patterns it just subscribed to, then the last minute of those
    /// that are numbers (<see cref="HistoryMessage"/>), so its charts are full at once.
    /// </summary>
    public async Task SendStateAsync(string connectionId, IEnumerable<string> patterns, CancellationToken cancellationToken)
    {
        await _sending.WaitAsync(cancellationToken);
        try
        {
            var values = _store.Snapshot(patterns);
            if (values.Count > 0)
            {
                await _hub.Clients.Client(connectionId).Data(Message(values));
                if (HistoryOf(values.Keys) is { Keys.Count: > 0 } history)
                {
                    await _hub.Clients.Client(connectionId).History(history);
                }
            }
        }
        finally
        {
            _sending.Release();
        }
    }

    public override void Dispose()
    {
        _store.Changed -= OnChanged;
        _sending.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(BatchInterval, _time);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    await FlushAsync(stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "Sending data to SignalR clients failed");
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down.
        }
    }

    private void OnChanged(IReadOnlyCollection<string> keys)
    {
        lock (_pendingGate)
        {
            _pending.UnionWith(keys);
        }
    }

    private async Task FlushAsync(CancellationToken cancellationToken)
    {
        HashSet<string> changed;
        lock (_pendingGate)
        {
            if (_pending.Count == 0)
            {
                return;
            }

            changed = _pending;
            _pending = new HashSet<string>(StringComparer.Ordinal);
        }

        await _sending.WaitAsync(cancellationToken);
        try
        {
            foreach (var (clientId, patterns) in _demand.AllSubscriptions())
            {
                if (!clientId.StartsWith(ClientPrefix, StringComparison.Ordinal))
                {
                    continue;
                }

                var values = new Dictionary<string, DataValue>(StringComparer.Ordinal);
                foreach (var key in changed)
                {
                    if (patterns.Any(p => DataKeys.Matches(p, key)) && _store.Get(key) is { } value)
                    {
                        values[key] = value;
                    }
                }

                if (values.Count == 0)
                {
                    continue;
                }

                try
                {
                    await _hub.Clients.Client(clientId[ClientPrefix.Length..]).Data(Message(values));
                }
                catch (Exception ex)
                {
                    // One client going away must not stop the others.
                    _logger.LogDebug(ex, "Could not send data to {Client}", clientId);
                }
            }
        }
        finally
        {
            _sending.Release();
        }
    }

    /// <summary>The kept readings of the keys, a reading a second with null for the seconds without one.</summary>
    private HistoryMessage? HistoryOf(IEnumerable<string> keys)
    {
        var series = new Dictionary<string, HistorySeriesDto>(StringComparer.Ordinal);
        foreach (var key in keys)
        {
            var readings = _history.Get(key);
            if (readings.Count == 0)
            {
                continue;
            }

            var from = readings[0].Second;
            var v = new double?[readings[^1].Second - from + 1];
            foreach (var reading in readings)
            {
                v[reading.Second - from] = reading.Value;
            }

            series[key] = new HistorySeriesDto(from, v);
        }

        return series.Count > 0 ? new HistoryMessage(_time.GetUtcNow().ToUnixTimeSeconds(), series) : null;
    }

    private DataMessage Message(IReadOnlyDictionary<string, DataValue> values) =>
        new(_time.GetUtcNow().ToUnixTimeSeconds(), values.ToDictionary(kv => kv.Key, kv => DataValueDto.From(kv.Value), StringComparer.Ordinal));
}
