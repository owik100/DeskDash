using DeskDash.Core.Data;

namespace DeskDash.Core.Subscriptions;

/// <summary>
/// Which data keys someone is watching right now, so expensive (<see cref="DataCost.OnDemand"/>) sources run only
/// while needed. Two kinds of demand:
/// <list type="bullet">
/// <item>subscriptions of connected clients (SignalR/WebSocket, phase 2): last until unsubscribed or disconnected;</item>
/// <item>HTTP leases: every GET /api/data extends the demand for its keys by <see cref="LeaseDuration"/> (30 s by default),
/// so a client that polls keeps its sources running, and one that stops polling releases them.</item>
/// </list>
/// Both take keys or patterns ("cpu.usage", "weather.*", "*"). Thread-safe.
/// </summary>
public sealed class DemandTracker
{
    public static readonly TimeSpan DefaultLeaseDuration = TimeSpan.FromSeconds(30);

    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, HashSet<string>> _subscriptions = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DateTimeOffset> _leases = new(StringComparer.Ordinal);
    private TimeSpan _leaseDuration;

    public DemandTracker(TimeProvider time, TimeSpan? leaseDuration = null)
    {
        _time = time;
        LeaseDuration = leaseDuration ?? DefaultLeaseDuration;
    }

    /// <summary>
    /// How long one HTTP request keeps its keys in demand. Can change while running (settings); leases already
    /// given keep their end time, the new length counts from the next request.
    /// </summary>
    public TimeSpan LeaseDuration
    {
        get { lock (_gate) { return _leaseDuration; } }
        set
        {
            ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(value, TimeSpan.Zero, nameof(LeaseDuration));
            lock (_gate) { _leaseDuration = value; }
        }
    }

    /// <summary>
    /// Raised (outside the lock) when a pattern that was not in demand becomes demanded, so a sleeping source can
    /// start at once instead of at its next tick. Not raised when demand ends: sources notice that on their next tick.
    /// </summary>
    public event Action? Changed;

    /// <summary>Adds patterns to a client's subscription. Subscribing twice to the same pattern counts once.</summary>
    public void Subscribe(string clientId, IEnumerable<string> patterns)
    {
        var list = Validate(patterns);
        bool added;
        lock (_gate)
        {
            var wasDemanded = list.Select(IsPatternActiveLocked).ToList();
            if (!_subscriptions.TryGetValue(clientId, out var set))
            {
                set = new HashSet<string>(StringComparer.Ordinal);
                _subscriptions[clientId] = set;
            }

            added = false;
            for (var i = 0; i < list.Count; i++)
            {
                added |= set.Add(list[i]) && !wasDemanded[i];
            }
        }

        if (added)
        {
            Changed?.Invoke();
        }
    }

    /// <summary>Removes patterns from a client's subscription; unknown ones are ignored.</summary>
    public void Unsubscribe(string clientId, IEnumerable<string> patterns)
    {
        lock (_gate)
        {
            if (!_subscriptions.TryGetValue(clientId, out var set))
            {
                return;
            }

            set.ExceptWith(patterns);
            if (set.Count == 0)
            {
                _subscriptions.Remove(clientId);
            }
        }
    }

    /// <summary>Drops every subscription of a client, e.g. when it disconnects.</summary>
    public void RemoveClient(string clientId)
    {
        lock (_gate)
        {
            _subscriptions.Remove(clientId);
        }
    }

    /// <summary>Patterns a client is subscribed to (empty for an unknown client).</summary>
    public IReadOnlyCollection<string> GetSubscriptions(string clientId)
    {
        lock (_gate)
        {
            return _subscriptions.TryGetValue(clientId, out var set) ? set.ToList() : [];
        }
    }

    /// <summary>Every client with its patterns, as a copy (to send each client the changes it watches).</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<string>> AllSubscriptions()
    {
        lock (_gate)
        {
            return _subscriptions.ToDictionary(kv => kv.Key, kv => (IReadOnlyList<string>)kv.Value.ToList(), StringComparer.Ordinal);
        }
    }

    /// <summary>Keeps the patterns in demand for <see cref="LeaseDuration"/> from now (HTTP requests).</summary>
    public void Lease(IEnumerable<string> patterns)
    {
        var list = Validate(patterns);
        bool added = false;
        lock (_gate)
        {
            var until = _time.GetUtcNow() + _leaseDuration;
            foreach (var pattern in list)
            {
                added |= !IsPatternActiveLocked(pattern);
                _leases[pattern] = until;
            }
        }

        if (added)
        {
            Changed?.Invoke();
        }
    }

    /// <summary>Whether anyone currently watches any of the keys (through a subscription or an unexpired lease).</summary>
    public bool IsDemanded(IEnumerable<string> keys)
    {
        lock (_gate)
        {
            RemoveExpiredLeasesLocked();
            var patterns = ActivePatternsLocked().ToList();
            return keys.Any(key => patterns.Exists(p => DataKeys.Matches(p, key)));
        }
    }

    /// <summary>Every pattern in demand right now: subscriptions and unexpired leases, without duplicates.</summary>
    public IReadOnlyCollection<string> ActivePatterns()
    {
        lock (_gate)
        {
            RemoveExpiredLeasesLocked();
            return ActivePatternsLocked().ToList();
        }
    }

    private IEnumerable<string> ActivePatternsLocked() =>
        _subscriptions.Values.SelectMany(s => s).Concat(_leases.Keys).Distinct(StringComparer.Ordinal);

    private bool IsPatternActiveLocked(string pattern) =>
        (_leases.TryGetValue(pattern, out var until) && until > _time.GetUtcNow()) ||
        _subscriptions.Values.Any(s => s.Contains(pattern));

    private void RemoveExpiredLeasesLocked()
    {
        var now = _time.GetUtcNow();
        foreach (var (pattern, until) in _leases.ToList())
        {
            if (until <= now)
            {
                _leases.Remove(pattern);
            }
        }
    }

    private static List<string> Validate(IEnumerable<string> patterns)
    {
        var list = patterns.Distinct(StringComparer.Ordinal).ToList();
        var invalid = list.Where(p => !DataKeys.IsValidPattern(p)).ToList();
        if (invalid.Count > 0)
        {
            throw new ArgumentException($"Invalid keys or patterns: {string.Join(", ", invalid)}", nameof(patterns));
        }

        return list;
    }
}
