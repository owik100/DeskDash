using System.Globalization;
using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// The reference rates of the European Central Bank from Frankfurter (frankfurter.dev): no account or key. One a working
/// day, published in the afternoon. All it gets is the currencies.
/// <para>
/// The bank gives what one euro costs in each currency, so everything is asked for that way in one request, and a pair
/// without the euro is worked out from its two rates.
/// </para>
/// </summary>
public sealed class FrankfurterRates : ICurrencySource, IDisposable
{
    /// <summary>The widget shows a part of it, down to a week.</summary>
    public const int HistoryDays = 365;

    private const string Url = "https://api.frankfurter.dev/v1/";
    private const string Euro = "EUR";

    private readonly TimeProvider _time;
    private readonly WebService _service;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 10 seconds when left out.</param>
    public FrankfurterRates(TimeProvider time, HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _time = time;
        _service = new WebService("Frankfurter", "message", (message, inner) => new RatesException(message, inner), handler, timeout);
    }

    public void Dispose() => _service.Dispose();

    public Task<IReadOnlyDictionary<RatePair, RateReport>> GetAsync(IReadOnlyCollection<RatePair> pairs, CancellationToken cancellationToken)
    {
        var from = DateOnly.FromDateTime(_time.GetUtcNow().UtcDateTime).AddDays(-HistoryDays).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var codes = pairs.SelectMany(p => new[] { p.Base, p.Quote }).Where(c => c != Euro).Distinct().Order(StringComparer.Ordinal);
        return _service.AskAsync($"{Url}{from}..?base={Euro}&symbols={string.Join(',', codes)}", root => Reports(root, pairs), cancellationToken);
    }

    private static IReadOnlyDictionary<RatePair, RateReport> Reports(JsonElement root, IReadOnlyCollection<RatePair> pairs)
    {
        var days = root.GetProperty("rates").EnumerateObject()
            .Select(day => (Date: DateOnly.ParseExact(day.Name, "yyyy-MM-dd", CultureInfo.InvariantCulture), Rates: day.Value))
            .OrderBy(day => day.Date)
            .ToList();

        var reports = new Dictionary<RatePair, RateReport>();
        foreach (var pair in pairs)
        {
            var known = new List<(DateOnly Date, double Rate)>();
            foreach (var (date, rates) in days)
            {
                if (InEuro(rates, pair.Base) is { } one && InEuro(rates, pair.Quote) is { } other)
                {
                    known.Add((date, Rounding.Digits(other / one, 7)));
                }
            }

            if (known.Count == 0)
            {
                continue;
            }

            var (last, rate) = known[^1];
            double? change = known.Count > 1 ? Math.Round((rate / known[^2].Rate - 1) * 100, 3) : null;
            reports[pair] = new RateReport(pair.Base, Currencies.Find(pair.Base)?.Name ?? pair.Base, rate, change, last, known.ConvertAll(k => k.Rate), HistoryDays);
        }

        return reports;
    }

    /// <summary>How much of the currency one euro is.</summary>
    private static double? InEuro(JsonElement rates, string code) =>
        code == Euro ? 1 : JsonParts.Number(rates, code) is > 0 and var rate ? rate : null;
}
