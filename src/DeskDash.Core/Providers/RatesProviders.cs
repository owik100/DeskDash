using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>currency.&lt;pair&gt;.rate: the rates between currencies someone watches, all in one request.</summary>
public sealed class CurrencyProvider(ICurrencySource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<CurrencyProvider> logger)
    : WatchedKeysProvider<RatePair>(new("Exchange rates", Interval, MaxAge, MaxPairs), store, demand, time, logger)
{
    /// <summary>There is a new rate once a working day; an hour is how late it can be here.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    /// <summary>A rate says which day it is of, and Friday's is the one there is until Monday afternoon.</summary>
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(3);

    public const int MaxPairs = 30;

    protected override bool TryParse(string key, out RatePair item) => RatePair.TryParse(key, out item) && !item.IsCoin;

    protected override object BatchOf(RatePair item) => "all";

    protected override async Task<IReadOnlyDictionary<RatePair, JsonObject>> FetchAsync(IReadOnlyList<RatePair> items, CancellationToken cancellationToken) =>
        (await source.GetAsync(items, cancellationToken)).ToDictionary(r => r.Key, r => r.Value.ToJson(r.Key, Time.GetUtcNow()));
}

/// <summary>crypto.&lt;coin&gt;_&lt;currency&gt;.rate: the prices of the coins someone watches, one request for each currency they are in.</summary>
public sealed class CoinProvider(ICoinSource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<CoinProvider> logger)
    : WatchedKeysProvider<RatePair>(new("Crypto prices", Interval, MaxAge, MaxPairs), store, demand, time, logger)
{
    /// <summary>The service answers about five requests a minute without an account, shared by everyone at the same address.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    public static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);

    public const int MaxPairs = 30;

    protected override bool TryParse(string key, out RatePair item) => RatePair.TryParse(key, out item) && item.IsCoin;

    protected override object BatchOf(RatePair item) => item.Quote;

    protected override async Task<IReadOnlyDictionary<RatePair, JsonObject>> FetchAsync(IReadOnlyList<RatePair> items, CancellationToken cancellationToken) =>
        (await source.GetAsync(items, cancellationToken)).ToDictionary(r => r.Key, r => r.Value.ToJson(r.Key, Time.GetUtcNow()));
}

/// <summary>
/// crypto.&lt;coin&gt;_&lt;currency&gt;.year: the last 365 days of the coins shown on a longer chart than the week that comes with
/// the price: { "at": ..., "history": [...], "days": 365 }.
/// </summary>
public sealed class CoinYearProvider(ICoinSource source, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<CoinYearProvider> logger)
    : WatchedKeysProvider<RatePair>(new("Crypto history", Interval, MaxAge, MaxPairs, MaxAtOnce: 1), store, demand, time, logger)
{
    /// <summary>A point a day: a few hours change little, and the price now comes with the rate.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(2);

    public const int MaxPairs = CoinProvider.MaxPairs;

    protected override bool TryParse(string key, out RatePair item) => RatePair.TryParseYear(key, out item);

    protected override async Task<IReadOnlyDictionary<RatePair, JsonObject>> FetchAsync(IReadOnlyList<RatePair> items, CancellationToken cancellationToken)
    {
        var values = new Dictionary<RatePair, JsonObject>();
        foreach (var pair in items)
        {
            var year = await source.YearAsync(pair, cancellationToken);
            values[pair] = new JsonObject
            {
                ["at"] = Time.GetUtcNow().ToUnixTimeSeconds(),
                ["history"] = new JsonArray([.. year.Select(price => JsonValue.Create(price))]),
                ["days"] = 365,
            };
        }

        return values;
    }
}
