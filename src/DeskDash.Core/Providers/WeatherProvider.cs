using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>weather.&lt;place&gt;.report: the weather of every place someone watches, each asked for on its own.</summary>
public sealed class WeatherProvider(IWeatherSource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<WeatherProvider> logger)
    : WatchedKeysProvider<WeatherPlace>(new("Weather", Interval, MaxAge, MaxPlaces), store, demand, time, logger)
{
    /// <summary>The service's own step for the weather now.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    public static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);

    /// <summary>The app counts with it too (mobile/lib/online-keys.ts).</summary>
    public const int MaxPlaces = 12;

    protected override bool TryParse(string key, out WeatherPlace item) => WeatherPlace.TryParse(key, out item);

    protected override async Task<IReadOnlyDictionary<WeatherPlace, JsonObject>> FetchAsync(IReadOnlyList<WeatherPlace> items, CancellationToken cancellationToken)
    {
        var values = new Dictionary<WeatherPlace, JsonObject>();
        foreach (var place in items)
        {
            values[place] = (await source.GetAsync(place, cancellationToken)).ToJson(Time.GetUtcNow());
        }

        return values;
    }
}
