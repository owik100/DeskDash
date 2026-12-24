using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DeskDash.Core.Platform;

/// <summary>Exchange rates from the internet: what one of a thing costs in a currency.</summary>
public interface IRatesSource
{
    /// <summary>
    /// The rates of the pairs, asked for together; a pair the service does not know is left out. Throws
    /// <see cref="RatesException"/> when there is no answer.
    /// </summary>
    Task<IReadOnlyDictionary<RatePair, RateReport>> GetAsync(IReadOnlyCollection<RatePair> pairs, CancellationToken cancellationToken);
}

/// <summary>Rates between two currencies.</summary>
public interface ICurrencySource : IRatesSource;

/// <summary>Prices of cryptocurrencies.</summary>
public interface ICoinSource : IRatesSource
{
    /// <summary>The coins to choose from, the biggest first. Throws <see cref="RatesException"/> when there is no answer.</summary>
    Task<IReadOnlyList<Coin>> CoinsAsync(CancellationToken cancellationToken);

    /// <summary>
    /// The price on each of the last 365 days, the oldest first and the last one now. One request for each coin. Throws
    /// <see cref="RatesException"/> when there is no answer.
    /// </summary>
    Task<IReadOnlyList<double>> YearAsync(RatePair pair, CancellationToken cancellationToken);
}

/// <summary>The rates' service gave no usable answer; the message says why, for the log and the panel.</summary>
public sealed class RatesException(string message, Exception? inner = null) : OnlineException(message, inner);

/// <param name="Id">The service's name of it, "bitcoin": the symbol is not enough, several coins can share one.</param>
/// <param name="Symbol">"BTC".</param>
public sealed record Coin(string Id, string Symbol, string Name);

/// <param name="Code">ISO 4217: "PLN".</param>
/// <param name="ForCoins">Whether the prices of cryptocurrencies come in it.</param>
public sealed record Currency(string Code, string Name, bool ForCoins = true);

/// <summary>The euro and the currencies the European Central Bank publishes a rate of.</summary>
public static class Currencies
{
    public static IReadOnlyList<Currency> All { get; } =
    [
        new("AUD", "Australian dollar"),
        new("BRL", "Brazilian real"),
        new("CAD", "Canadian dollar"),
        new("CHF", "Swiss franc"),
        new("CNY", "Chinese yuan"),
        new("CZK", "Czech koruna"),
        new("DKK", "Danish krone"),
        new("EUR", "Euro"),
        new("GBP", "British pound"),
        new("HKD", "Hong Kong dollar"),
        new("HUF", "Hungarian forint"),
        new("IDR", "Indonesian rupiah"),
        new("ILS", "Israeli shekel"),
        new("INR", "Indian rupee"),
        new("ISK", "Icelandic króna", ForCoins: false),
        new("JPY", "Japanese yen"),
        new("KRW", "South Korean won"),
        new("MXN", "Mexican peso"),
        new("MYR", "Malaysian ringgit"),
        new("NOK", "Norwegian krone"),
        new("NZD", "New Zealand dollar"),
        new("PHP", "Philippine peso"),
        new("PLN", "Polish złoty"),
        new("RON", "Romanian leu", ForCoins: false),
        new("SEK", "Swedish krona"),
        new("SGD", "Singapore dollar"),
        new("THB", "Thai baht"),
        new("TRY", "Turkish lira"),
        new("USD", "US dollar"),
        new("ZAR", "South African rand"),
    ];

    private static readonly Dictionary<string, Currency> ByCode = All.ToDictionary(c => c.Code, StringComparer.Ordinal);

    /// <param name="code">In capitals.</param>
    public static Currency? Find(string code) => ByCode.GetValueOrDefault(code);
}

/// <summary>
/// What is priced and in which currency. Its data key carries it, "currency.eur_pln.rate" or "crypto.bitcoin_pln.rate",
/// so a widget needs nothing set up on the server, and two widgets with the same pair share one key.
/// </summary>
public readonly partial record struct RatePair
{
    private const string RateSuffix = ".rate";
    private const string YearSuffix = ".year";

    private RatePair(bool isCoin, string @base, string quote)
    {
        IsCoin = isCoin;
        Base = @base;
        Quote = quote;
    }

    public bool IsCoin { get; }

    /// <summary>The currency's code in capitals, or the coin's id.</summary>
    public string Base { get; }

    /// <summary>The code of the currency the rate is in.</summary>
    public string Quote { get; }

    /// <summary>The data key of its rate.</summary>
    public string Key => $"{(IsCoin ? "crypto" : "currency")}.{Base.ToLowerInvariant()}_{Quote.ToLowerInvariant()}{RateSuffix}";

    /// <summary>
    /// The data key of a coin's last year, "crypto.bitcoin_pln.year": apart from its rate, which has only the last week, as
    /// it takes a request of its own that most widgets don't need. A currency has the year in its rate.
    /// </summary>
    public string YearKey => Key[..^RateSuffix.Length] + YearSuffix;

    /// <summary>The pair of a coin's year key; false for any other key.</summary>
    public static bool TryParseYear(string key, out RatePair pair)
    {
        pair = default;
        return key.EndsWith(YearSuffix, StringComparison.Ordinal) && TryParse(key[..^YearSuffix.Length] + RateSuffix, out pair) && pair.IsCoin;
    }

    /// <summary>The pair of a rate's key; false for any other key, and for a currency there are no rates of.</summary>
    public static bool TryParse(string key, out RatePair pair)
    {
        pair = default;
        var match = KeyRegex().Match(key);
        if (!match.Success || Currencies.Find(match.Groups["quote"].Value.ToUpperInvariant()) is not { } quote)
        {
            return false;
        }

        if (match.Groups["coin"] is { Success: true } coin)
        {
            pair = new(true, coin.Value, quote.Code);
            return quote.ForCoins;
        }

        if (Currencies.Find(match.Groups["currency"].Value.ToUpperInvariant()) is not { } currency || currency == quote)
        {
            return false;
        }

        pair = new(false, currency.Code, quote.Code);
        return true;
    }

    [GeneratedRegex(@"^(crypto\.(?<coin>[a-z0-9][a-z0-9-]{0,99})|currency\.(?<currency>[a-z]{3}))_(?<quote>[a-z]{3})\.rate\z", RegexOptions.ExplicitCapture)]
    private static partial Regex KeyRegex();
}

/// <summary>What one of the base costs now, and how it got there.</summary>
/// <param name="Symbol">How the base is written: "EUR", "BTC".</param>
/// <param name="Name">"Euro", "Bitcoin".</param>
/// <param name="ChangePercent">Since the previous working day's rate for a currency, over 24 hours for a coin; null when not known.</param>
/// <param name="Date">The day a currency's rate is of: there is one a working day. Null for a coin, whose price is of now.</param>
/// <param name="History">Rates at even steps, the oldest first, the last one now; empty when not known.</param>
/// <param name="HistoryDays">How many days the history covers.</param>
/// <param name="WeekChangePercent">Over 7 days for a coin, whose history has the shape of its price in dollars; null for a currency, whose history tells it.</param>
public sealed record RateReport(
    string Symbol, string Name, double Rate, double? ChangePercent, DateOnly? Date, IReadOnlyList<double> History, int HistoryDays,
    double? WeekChangePercent = null)
{
    /// <summary>The value of the pair's data key; the time is Unix seconds.</summary>
    /// <param name="at">When the report was fetched.</param>
    public JsonObject ToJson(RatePair pair, DateTimeOffset at) => new()
    {
        ["at"] = at.ToUnixTimeSeconds(),
        ["base"] = Symbol,
        ["name"] = Name,
        ["quote"] = pair.Quote,
        ["rate"] = Rate,
        ["change"] = ChangePercent,
        ["weekChange"] = WeekChangePercent,
        ["date"] = Date?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
        ["history"] = new JsonArray([.. History.Select(rate => JsonValue.Create(rate))]),
        ["days"] = HistoryDays,
    };
}
