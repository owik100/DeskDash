using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up rates that swing slowly around a fixed value. Nothing is asked on the internet. Set <see cref="Fixed"/> to
/// answer something else in tests, or to fail.
/// </summary>
public sealed class FakeRatesSource : ICurrencySource, ICoinSource
{
    private static readonly (Coin Coin, double InDollars)[] Known =
    [
        (new("bitcoin", "BTC", "Bitcoin"), 50000),
        (new("ethereum", "ETH", "Ethereum"), 1600),
        (new("solana", "SOL", "Solana"), 80),
        (new("dogecoin", "DOGE", "Dogecoin"), 0.08),
    ];

    private readonly TimeProvider _time;
    private int _requests;

    public FakeRatesSource(TimeProvider time)
    {
        _time = time;
    }

    /// <summary>When set, <see cref="GetAsync"/> returns what it returns for each pair (null: not known), and throws what it throws.</summary>
    public Func<RatePair, RateReport?>? Fixed { get; set; }

    /// <summary>How many times <see cref="GetAsync"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public Task<IReadOnlyDictionary<RatePair, RateReport>> GetAsync(IReadOnlyCollection<RatePair> pairs, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        try
        {
            var reports = new Dictionary<RatePair, RateReport>();
            foreach (var pair in pairs)
            {
                if ((Fixed is { } answer ? answer(pair) : MadeUp(pair)) is { } report)
                {
                    reports[pair] = report;
                }
            }

            return Task.FromResult<IReadOnlyDictionary<RatePair, RateReport>>(reports);
        }
        catch (Exception ex)
        {
            return Task.FromException<IReadOnlyDictionary<RatePair, RateReport>>(ex);
        }
    }

    public Task<IReadOnlyList<Coin>> CoinsAsync(CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<Coin>>(Known.Select(k => k.Coin).ToList());

    public Task<IReadOnlyList<double>> YearAsync(RatePair pair, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        var known = Known.FirstOrDefault(k => k.Coin.Id == pair.Base);
        if (known.Coin is null)
        {
            return Task.FromException<IReadOnlyList<double>>(new RatesException("No such coin."));
        }

        var today = (int)(_time.GetUtcNow().ToUnixTimeSeconds() / 86400);
        return Task.FromResult<IReadOnlyList<double>>(Enumerable.Range(0, 366).Select(i => At(known.InDollars / InDollars(pair.Quote), today - 365 + i, 0.2)).ToList());
    }

    private RateReport? MadeUp(RatePair pair)
    {
        var now = _time.GetUtcNow();
        if (!pair.IsCoin)
        {
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            var days = Enumerable.Range(0, 256).Select(i => At(InDollars(pair.Base) / InDollars(pair.Quote), today.DayNumber - 255 + i, 0.01)).ToList();
            return new RateReport(pair.Base, Currencies.Find(pair.Base)!.Name, days[^1], Change(days[^2], days[^1]), today, days, 365);
        }

        var known = Known.FirstOrDefault(k => k.Coin.Id == pair.Base);
        if (known.Coin is null)
        {
            return null;
        }

        var hour = (int)(now.ToUnixTimeSeconds() / 3600);
        var hours = Enumerable.Range(0, 168).Select(i => At(known.InDollars / InDollars(pair.Quote), hour - 167 + i, 0.04)).ToList();
        return new RateReport(known.Coin.Symbol, known.Coin.Name, hours[^1], Change(hours[^25], hours[^1]), null, hours, 7, Change(hours[0], hours[^1]));
    }

    /// <summary>Roughly right for a few, and the same for the rest.</summary>
    private static double InDollars(string code) => code switch
    {
        "EUR" => 1.07,
        "GBP" => 1.25,
        "CHF" => 1.12,
        "PLN" => 0.24,
        "JPY" => 0.0062,
        "USD" => 1,
        _ => 0.5,
    };

    private static double At(double middle, int step, double swing) => middle * (1 + swing * Math.Sin(step / 9.0) + swing / 3 * Math.Sin(step / 2.0));

    private static double Change(double before, double now) => Math.Round((now / before - 1) * 100, 3);
}
