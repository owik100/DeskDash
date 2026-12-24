using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Prices of cryptocurrencies from CoinGecko (coingecko.com): no account or key for a few requests a minute, and it asks
/// to be named where its data is shown. All it gets is the coins and the currency; the names typed in the editor are
/// looked up here, in a list of the biggest coins fetched once a day.
/// </summary>
public sealed class CoinGeckoPrices : ICoinSource, IDisposable
{
    public const int HistoryDays = 7;
    public const int Coins = 250;

    public static readonly TimeSpan CoinsFor = TimeSpan.FromDays(1);

    private const string CoinsUrl = "https://api.coingecko.com/api/v3/coins/";
    private const string Url = CoinsUrl + "markets";

    private readonly TimeProvider _time;
    private readonly WebService _service;
    private readonly SemaphoreSlim _coinsGate = new(1, 1);
    private (DateTimeOffset At, IReadOnlyList<Coin> List)? _coins;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 10 seconds when left out.</param>
    public CoinGeckoPrices(TimeProvider time, HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _time = time;
        // It answers 403 to a request that does not name a client.
        _service = new WebService("CoinGecko", "error", (message, inner) => new RatesException(message, inner), handler, timeout, "dotnet-httpclient/1.0");
    }

    public void Dispose()
    {
        _service.Dispose();
        _coinsGate.Dispose();
    }

    public async Task<IReadOnlyDictionary<RatePair, RateReport>> GetAsync(IReadOnlyCollection<RatePair> pairs, CancellationToken cancellationToken)
    {
        var reports = new Dictionary<RatePair, RateReport>();
        foreach (var inOne in pairs.GroupBy(p => p.Quote))
        {
            var ids = Uri.EscapeDataString(string.Join(',', inOne.Select(p => p.Base).Order(StringComparer.Ordinal)));
            var url = $"{Url}?vs_currency={inOne.Key.ToLowerInvariant()}&ids={ids}&sparkline=true&price_change_percentage=24h,7d";
            var found = await _service.AskAsync(url, Prices, cancellationToken);
            foreach (var pair in inOne)
            {
                if (found.TryGetValue(pair.Base, out var report))
                {
                    reports[pair] = report;
                }
            }
        }

        return reports;
    }

    public async Task<IReadOnlyList<Coin>> CoinsAsync(CancellationToken cancellationToken)
    {
        await _coinsGate.WaitAsync(cancellationToken);
        try
        {
            var now = _time.GetUtcNow();
            if (_coins is { } known && now >= known.At && now - known.At < CoinsFor)
            {
                return known.List;
            }

            var list = await _service.AskAsync($"{Url}?vs_currency=usd&order=market_cap_desc&per_page={Coins}&page=1", Biggest, cancellationToken);
            _coins = (now, list);
            return list;
        }
        finally
        {
            _coinsGate.Release();
        }
    }

    public Task<IReadOnlyList<double>> YearAsync(RatePair pair, CancellationToken cancellationToken) =>
        _service.AskAsync($"{CoinsUrl}{Uri.EscapeDataString(pair.Base)}/market_chart?vs_currency={pair.Quote.ToLowerInvariant()}&days=365&interval=daily", Year, cancellationToken);

    /// <summary>{ "prices": [[time, price], ...] }, in the currency asked for.</summary>
    private static IReadOnlyList<double> Year(JsonElement root) =>
        root.GetProperty("prices").EnumerateArray()
            .Where(p => p[1].ValueKind == JsonValueKind.Number)
            .Select(p => Rounding.Digits(p[1].GetDouble(), 6))
            .ToList();

    private static IReadOnlyList<Coin> Biggest(JsonElement root) =>
        root.EnumerateArray().Select(c => new Coin(c.GetProperty("id").GetString() ?? "", Symbol(c), Name(c)))
            // Its key must be one we can read back.
            .Where(c => RatePair.TryParse($"crypto.{c.Id}_usd.rate", out _))
            .ToList();

    private static Dictionary<string, RateReport> Prices(JsonElement root)
    {
        var reports = new Dictionary<string, RateReport>(StringComparer.Ordinal);
        foreach (var coin in root.EnumerateArray())
        {
            if (JsonParts.Number(coin, "current_price") is { } price)
            {
                double? change = JsonParts.Number(coin, "price_change_percentage_24h_in_currency") ?? JsonParts.Number(coin, "price_change_percentage_24h");
                reports[coin.GetProperty("id").GetString() ?? ""] = new RateReport(
                    Symbol(coin), Name(coin), price, Percent(change), null, History(coin, price), HistoryDays,
                    Percent(JsonParts.Number(coin, "price_change_percentage_7d_in_currency")));
            }
        }

        return reports;
    }

    /// <summary>
    /// The last seven days, a point an hour. They come in dollars whatever the currency asked for, so they are scaled to end at the price
    /// now: the shape is the coin's in dollars, which in another currency differs only by how that one moved in the week.
    /// </summary>
    private static IReadOnlyList<double> History(JsonElement coin, double price)
    {
        if (JsonParts.Object(coin, "sparkline_in_7d") is not { } week || !week.TryGetProperty("price", out var list) || list.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var hours = list.EnumerateArray().Where(p => p.ValueKind == JsonValueKind.Number).Select(p => p.GetDouble()).ToList();
        if (hours.Count < 2 || hours[^1] <= 0)
        {
            return [];
        }

        var scale = price / hours[^1];
        return hours.ConvertAll(p => Rounding.Digits(p * scale, 6));
    }

    private static double? Percent(double? change) => change is { } c ? Math.Round(c, 3) : null;

    private static string Symbol(JsonElement coin) => (JsonParts.Text(coin, "symbol") ?? "").ToUpperInvariant();

    private static string Name(JsonElement coin) => JsonParts.Text(coin, "name") ?? "";
}
