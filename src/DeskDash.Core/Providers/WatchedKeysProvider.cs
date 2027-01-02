using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>A provider whose keys are the ones asked for; run by the server's WatchedKeysWorker.</summary>
public interface IWatchedKeys
{
    /// <summary>What it brings, for the log: "Weather".</summary>
    string Name { get; }

    /// <summary>
    /// Gives the items asked for now their keys, so a client that has just subscribed finds them in the store. Called
    /// when the demand changes; fetches nothing. Returns whether any item is watched.
    /// </summary>
    bool Follow();

    /// <summary>Fetches the watched items whose time has come, and waits for them. Returns whether any item is watched.</summary>
    Task<bool> RefreshAsync(CancellationToken cancellationToken);
}

/// <param name="Name">What the keys bring, for the log and the key's description: "Weather".</param>
/// <param name="Interval">How often a watched item is fetched.</param>
/// <param name="MaxAge">A value older than this says nothing about now and is dropped.</param>
/// <param name="MaxItems">
/// Items kept at once: a client can ask for any, and the services are free for a sensible number of requests. For one
/// more, an item nobody watches makes room.
/// </param>
/// <param name="MaxAtOnce">Requests in one refresh, for a service that takes only a few a minute; the others wait for the next one.</param>
public sealed record WatchedKeysRules(string Name, TimeSpan Interval, TimeSpan MaxAge, int MaxItems, int MaxAtOnce = int.MaxValue);

/// <summary>
/// Data from the internet about whatever the widgets ask for (the weather of a city, the rate of a currency). Not an
/// <see cref="IDataProvider"/>: its keys are not known ahead, an item gets its key when a widget first asks for it
/// (<see cref="Follow"/>), and each has its own time to be fetched.
/// <para>
/// An item is fetched every interval, only while watched; back within that time (another page and back) it still has its
/// value. When the service does not answer, the last value stays, marked stale, and is tried again after a minute, then
/// less and less often; one older than the most allowed is dropped.
/// </para>
/// </summary>
/// <typeparam name="T">What a key stands for; equal for equal keys.</typeparam>
public abstract class WatchedKeysProvider<T> : IWatchedKeys
    where T : notnull
{
    /// <summary>The wait after the first failure; doubled with each next one, up to the interval.</summary>
    public static readonly TimeSpan FirstRetry = TimeSpan.FromMinutes(1);

    private readonly WatchedKeysRules _rules;
    private readonly IDataStore _store;
    private readonly DemandTracker _demand;
    private readonly ILogger _logger;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.Ordinal);
    private bool _full;

    protected WatchedKeysProvider(WatchedKeysRules rules, IDataStore store, DemandTracker demand, TimeProvider time, ILogger logger)
    {
        _rules = rules;
        _store = store;
        _demand = demand;
        Time = time;
        _logger = logger;
    }

    public string Name => _rules.Name;

    protected TimeProvider Time { get; }

    /// <summary>The item of a key; false for a key of something else.</summary>
    protected abstract bool TryParse(string key, out T item);

    /// <summary>
    /// The values of these items, asked for together; one the service does not know is left out. Throws when there is no
    /// answer: an <see cref="OnlineException"/> when the service is to blame.
    /// </summary>
    protected abstract Task<IReadOnlyDictionary<T, JsonObject>> FetchAsync(IReadOnlyList<T> items, CancellationToken cancellationToken);

    /// <summary>
    /// Items with an equal batch are fetched together: when the time of one comes, the others come along. Each on its own
    /// when not overridden.
    /// </summary>
    protected virtual object BatchOf(T item) => item;

    private sealed class Entry(T item)
    {
        public T Item { get; } = item;
        public DateTimeOffset? FetchedAt { get; set; }
        public DateTimeOffset NextTry { get; set; } = DateTimeOffset.MinValue;
        public int Failures { get; set; }
    }

    public bool Follow()
    {
        lock (_gate)
        {
            var watched = Watched();
            foreach (var (key, item) in watched)
            {
                if (!_entries.ContainsKey(key) && MakeRoom(watched))
                {
                    _store.Register([new DataKeyInfo(key, DataValueType.Object, _rules.Name, Cost: DataCost.OnDemand, Listed: false)]);
                    _entries[key] = new Entry(item);
                }
            }

            DropOld();
            return watched.Count > 0;
        }
    }

    public async Task<bool> RefreshAsync(CancellationToken cancellationToken)
    {
        var any = Follow();
        List<List<KeyValuePair<string, Entry>>> due;
        lock (_gate)
        {
            var now = Time.GetUtcNow();
            var watched = Watched();
            // Further away than any wait: the clock was set back meanwhile.
            due = _entries.Where(e => watched.ContainsKey(e.Key))
                .GroupBy(e => BatchOf(e.Value.Item))
                .Where(batch => batch.Any(e => e.Value.NextTry <= now || e.Value.NextTry > now + _rules.Interval))
                // Those waiting the longest first, so one that fails does not keep the others from their turn.
                .OrderBy(batch => batch.Min(e => e.Value.NextTry))
                .Take(_rules.MaxAtOnce)
                .Select(batch => batch.ToList())
                .ToList();
        }

        await Task.WhenAll(due.Select(batch => FetchAsync(batch, cancellationToken)));
        return any;
    }

    /// <summary>Lets the items that failed be tried at the next look, not when their wait ends: what was missing is there now.</summary>
    public void RetryFailed()
    {
        lock (_gate)
        {
            foreach (var entry in _entries.Values.Where(e => e.Failures > 0))
            {
                entry.NextTry = DateTimeOffset.MinValue;
            }
        }
    }

    private async Task FetchAsync(List<KeyValuePair<string, Entry>> batch, CancellationToken cancellationToken)
    {
        IReadOnlyDictionary<T, JsonObject>? values = null;
        Exception? problem = null;
        try
        {
            values = await FetchAsync(batch.ConvertAll(e => e.Value.Item), cancellationToken);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            problem = ex;
        }

        lock (_gate)
        {
            var now = Time.GetUtcNow();
            var failed = new List<string>();
            foreach (var (key, entry) in batch)
            {
                if (!_entries.TryGetValue(key, out var current) || current != entry)
                {
                    continue; // made room for another meanwhile
                }

                if (values is not null && values.TryGetValue(entry.Item, out var value))
                {
                    if (entry.Failures > 0)
                    {
                        _logger.LogInformation("{Name}: {Key} is back", _rules.Name, key);
                    }

                    entry.Failures = 0;
                    entry.FetchedAt = now;
                    entry.NextTry = now + _rules.Interval;
                    _store.Publish([new(key, value)]);
                    continue;
                }

                entry.Failures++;
                var wait = FirstRetry * Math.Pow(2, Math.Min(entry.Failures - 1, 10));
                entry.NextTry = now + (wait < _rules.Interval ? wait : _rules.Interval);
                if (entry.Failures == 1)
                {
                    failed.Add(key);
                }

                _store.MarkStale([key]);
            }

            if (failed.Count > 0)
            {
                // The words are enough for a service that can't be reached; anything else is a mistake of ours.
                _logger.LogWarning(problem is OnlineException ? null : problem, "{Name}: nothing for {Keys}: {Problem} Trying again, less often each time",
                    _rules.Name, string.Join(", ", failed), problem?.Message ?? "The service does not know it.");
            }

            DropOld();
        }
    }

    private Dictionary<string, T> Watched()
    {
        var watched = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var pattern in _demand.ActivePatterns())
        {
            // Only whole keys: "weather.*" watches the places there are, but names none.
            if (TryParse(pattern, out var item))
            {
                watched[pattern] = item;
            }
        }

        return watched;
    }

    private bool MakeRoom(Dictionary<string, T> watched)
    {
        if (_entries.Count < _rules.MaxItems)
        {
            _full = false;
            return true;
        }

        if (_entries.Keys.FirstOrDefault(key => !watched.ContainsKey(key)) is { } unwatched)
        {
            _entries.Remove(unwatched);
            _store.Unregister([unwatched]);
            return true;
        }

        if (!_full)
        {
            _full = true;
            _logger.LogWarning("{Name}: more than {Max} are watched at once, the others get nothing", _rules.Name, _rules.MaxItems);
        }

        return false;
    }

    private void DropOld()
    {
        var now = Time.GetUtcNow();
        foreach (var (key, entry) in _entries)
        {
            if (entry.FetchedAt is { } at && now - at > _rules.MaxAge)
            {
                entry.FetchedAt = null;
                _store.Publish([new(key, null)]);
            }
        }
    }
}
