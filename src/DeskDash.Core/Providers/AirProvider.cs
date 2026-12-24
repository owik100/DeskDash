using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>air.&lt;place&gt;.report: the air of every place someone watches, each asked for on its own.</summary>
public sealed class AirProvider(IWeatherSource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<AirProvider> logger)
    : WatchedKeysProvider<WeatherPlace>(new("Air quality", Interval, MaxAge, MaxPlaces), store, demand, time, logger)
{
    /// <summary>The service has a value an hour; twice as often, so a new hour is not long in coming.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);

    public static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);

    public const int MaxPlaces = WeatherProvider.MaxPlaces;

    protected override bool TryParse(string key, out WeatherPlace item) => WeatherPlace.TryParseAir(key, out item);

    protected override async Task<IReadOnlyDictionary<WeatherPlace, JsonObject>> FetchAsync(IReadOnlyList<WeatherPlace> items, CancellationToken cancellationToken)
    {
        var values = new Dictionary<WeatherPlace, JsonObject>();
        foreach (var place in items)
        {
            values[place] = (await source.GetAirAsync(place, cancellationToken)).ToJson(Time.GetUtcNow());
        }

        return values;
    }
}
