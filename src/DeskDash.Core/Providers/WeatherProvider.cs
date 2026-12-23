using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>
/// weather.&lt;place&gt;.report: the weather of every place someone watches. Not an <see cref="IDataProvider"/>: its keys are
/// not known ahead, a place gets its key when a widget first asks for it (<see cref="Follow"/>), and each place has its
/// own time to be fetched.
/// <para>
/// A place is fetched every <see cref="Interval"/>, only while watched; back within that time (another page and back) it
/// still has its report. When the service does not answer, the last report stays, marked stale, and is tried again after
/// a minute, then less and less often; one older than <see cref="MaxAge"/> says nothing about now and is dropped.
/// </para>
/// </summary>
public sealed class WeatherProvider
{
    /// <summary>The service's own step for the weather now.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    public static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);

    /// <summary>The wait after the first failure; doubled with each next one, up to <see cref="Interval"/>.</summary>
    public static readonly TimeSpan FirstRetry = TimeSpan.FromMinutes(1);

    /// <summary>
    /// Places kept at once: a client can ask for any, and the service is free for a sensible number of requests. For one
    /// more, a place nobody watches makes room.
    /// </summary>
    public const int MaxPlaces = 12;

    private readonly IWeatherSource _source;
    private readonly IDataStore _store;
    private readonly DemandTracker _demand;
    private readonly TimeProvider _time;
    private readonly ILogger<WeatherProvider> _logger;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Entry> _places = new(StringComparer.Ordinal);
    private bool _full;

    public WeatherProvider(IWeatherSource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<WeatherProvider> logger)
    {
        _source = source;
        _store = store;
        _demand = demand;
        _time = time;
        _logger = logger;
    }

    private sealed class Entry(WeatherPlace place)
    {
        public WeatherPlace Place { get; } = place;
        public DateTimeOffset? FetchedAt { get; set; }
        public DateTimeOffset NextTry { get; set; } = DateTimeOffset.MinValue;
        public int Failures { get; set; }
    }

    /// <summary>
    /// Gives the places asked for now their keys, so a client that has just subscribed finds them in the store. Called
    /// when the demand changes; fetches nothing. Returns whether any place is watched.
    /// </summary>
    public bool Follow()
    {
        lock (_gate)
        {
            var watched = Watched();
            foreach (var (key, place) in watched)
            {
                if (!_places.ContainsKey(key) && MakeRoom(watched))
                {
                    _store.Register([new DataKeyInfo(key, DataValueType.Object, "Weather of a place", Cost: DataCost.OnDemand, Listed: false)]);
                    _places[key] = new Entry(place);
                }
            }

            DropOld();
            return watched.Count > 0;
        }
    }

    /// <summary>Fetches the watched places whose time has come, and waits for them. Returns whether any place is watched.</summary>
    public async Task<bool> RefreshAsync(CancellationToken cancellationToken)
    {
        var any = Follow();
        List<KeyValuePair<string, Entry>> due;
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            var watched = Watched();
            // Further away than any wait: the clock was set back meanwhile.
            due = _places.Where(p => watched.ContainsKey(p.Key) && (p.Value.NextTry <= now || p.Value.NextTry > now + Interval)).ToList();
        }

        await Task.WhenAll(due.Select(p => FetchAsync(p.Key, p.Value, cancellationToken)));
        return any;
    }

    private async Task FetchAsync(string key, Entry entry, CancellationToken cancellationToken)
    {
        WeatherReport? report = null;
        Exception? problem = null;
        try
        {
            report = await _source.GetAsync(entry.Place, cancellationToken);
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            problem = ex;
        }

        lock (_gate)
        {
            if (!_places.TryGetValue(key, out var current) || current != entry)
            {
                return; // made room for another place meanwhile
            }

            var now = _time.GetUtcNow();
            if (report is not null)
            {
                if (entry.Failures > 0)
                {
                    _logger.LogInformation("Weather for {Key} is back", key);
                }

                entry.Failures = 0;
                entry.FetchedAt = now;
                entry.NextTry = now + Interval;
                _store.Publish([new(key, report.ToJson(now))]);
                return;
            }

            entry.Failures++;
            var wait = FirstRetry * Math.Pow(2, Math.Min(entry.Failures - 1, 10));
            entry.NextTry = now + (wait < Interval ? wait : Interval);
            if (entry.Failures == 1)
            {
                // The words are enough for a service that can't be reached; anything else is a mistake of ours.
                _logger.LogWarning(problem is WeatherException ? null : problem,
                    "No weather for {Key}: {Problem} Trying again, less often each time", key, problem!.Message);
            }

            _store.MarkStale([key]);
            DropOld();
        }
    }

    private Dictionary<string, WeatherPlace> Watched()
    {
        var watched = new Dictionary<string, WeatherPlace>(StringComparer.Ordinal);
        foreach (var pattern in _demand.ActivePatterns())
        {
            // Only whole keys: "weather.*" watches the places there are, but names none.
            if (WeatherPlace.TryParse(pattern, out var place))
            {
                watched[pattern] = place;
            }
        }

        return watched;
    }

    private bool MakeRoom(Dictionary<string, WeatherPlace> watched)
    {
        if (_places.Count < MaxPlaces)
        {
            _full = false;
            return true;
        }

        if (_places.Keys.FirstOrDefault(key => !watched.ContainsKey(key)) is { } unwatched)
        {
            _places.Remove(unwatched);
            _store.Unregister([unwatched]);
            return true;
        }

        if (!_full)
        {
            _full = true;
            _logger.LogWarning("Weather of more than {Max} places is watched at once: the others get none", MaxPlaces);
        }

        return false;
    }

    private void DropOld()
    {
        var now = _time.GetUtcNow();
        foreach (var (key, entry) in _places)
        {
            if (entry.FetchedAt is { } at && now - at > MaxAge)
            {
                entry.FetchedAt = null;
                _store.Publish([new(key, null)]);
            }
        }
    }
}
