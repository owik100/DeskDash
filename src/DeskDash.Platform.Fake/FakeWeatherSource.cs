using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up weather worked out from the time: warmer by day, another sky every few hours, and all kinds of it within the
/// week. Nothing is asked on the internet. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
public sealed class FakeWeatherSource : IWeatherSource
{
    /// <summary>WMO codes: clear, partly cloudy, overcast, fog, drizzle, rain, snow, thunderstorm.</summary>
    private static readonly int[] Codes = [0, 2, 3, 45, 53, 63, 73, 95];

    private static readonly FoundPlace[] Known =
    [
        new("Kraków", "Lesser Poland", "Poland", WeatherPlace.At(50.06, 19.94)),
        new("Warsaw", "Mazovia", "Poland", WeatherPlace.At(52.23, 21.01)),
        new("London", "England", "United Kingdom", WeatherPlace.At(51.51, -0.13)),
        new("London", "Ontario", "Canada", WeatherPlace.At(42.98, -81.23)),
        new("New York", "New York", "United States", WeatherPlace.At(40.71, -74.01)),
        new("Tokyo", "Tokyo", "Japan", WeatherPlace.At(35.69, 139.69)),
    ];

    private readonly TimeProvider _time;
    private int _requests;
    private int _airRequests;

    public FakeWeatherSource(TimeProvider time)
    {
        _time = time;
    }

    /// <summary>When set, <see cref="GetAsync"/> returns what it returns, and throws what it throws.</summary>
    public Func<WeatherPlace, WeatherReport>? Fixed { get; set; }

    /// <summary>How many times <see cref="GetAsync"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    /// <summary>The same for <see cref="GetAirAsync"/>.</summary>
    public Func<WeatherPlace, AirReport>? FixedAir { get; set; }

    public int AirRequests => Volatile.Read(ref _airRequests);

    public Task<WeatherReport> GetAsync(WeatherPlace place, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        try
        {
            return Task.FromResult(Fixed is { } answer ? answer(place) : MadeUp(place));
        }
        catch (Exception ex)
        {
            return Task.FromException<WeatherReport>(ex);
        }
    }

    public Task<AirReport> GetAirAsync(WeatherPlace place, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _airRequests);
        try
        {
            return Task.FromResult(FixedAir is { } answer ? answer(place) : MadeUpAir(place));
        }
        catch (Exception ex)
        {
            return Task.FromException<AirReport>(ex);
        }
    }

    public Task<IReadOnlyList<FoundPlace>> FindAsync(string name, string language, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<FoundPlace>>(Known.Where(p => p.Name.StartsWith(name, StringComparison.OrdinalIgnoreCase)).ToList());

    private WeatherReport MadeUp(WeatherPlace place)
    {
        var now = _time.GetUtcNow();
        var hour = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, 0, 0, TimeSpan.Zero);
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        var hours = Enumerable.Range(0, 24).Select(i => HourAt(place, hour.AddHours(i))).ToList();
        var days = Enumerable.Range(0, 7).Select(i =>
        {
            var date = today.AddDays(i);
            var midnight = new DateTimeOffset(date, TimeOnly.MinValue, TimeSpan.Zero);
            var code = Codes[(date.DayNumber + Shift(place)) % Codes.Length];
            return new WeatherDay(date, code, Temperature(place, midnight.AddHours(14)), Temperature(place, midnight.AddHours(2)),
                Chance(code), midnight.AddHours(6), midnight.AddHours(20));
        }).ToList();
        var temperature = Temperature(place, now);
        return new WeatherReport("UTC", temperature, temperature - 1.5, 64, 12, 230, hours[0].Code, IsDay(now), hours, days);
    }

    /// <summary>From good to very poor and back within the day, so every level shows.</summary>
    private AirReport MadeUpAir(WeatherPlace place)
    {
        var now = _time.GetUtcNow();
        var hour = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, 0, 0, TimeSpan.Zero);
        var hours = Enumerable.Range(0, 24).Select(i => new AirHour(hour.AddHours(i), Index(hour.AddHours(i)))).ToList();
        var index = hours[0].Index!.Value;
        return new AirReport("UTC", index, Math.Round(index * 0.5, 1), Math.Round(index * 0.8, 1), hours);

        double Index(DateTimeOffset at) => Math.Round(50 - 40 * Math.Cos((at.Hour + Shift(place)) / 12.0 * Math.PI));
    }

    private static WeatherHour HourAt(WeatherPlace place, DateTimeOffset at)
    {
        var code = Codes[(int)((at.ToUnixTimeSeconds() / 10800 + Shift(place)) % Codes.Length)];
        return new WeatherHour(at, Temperature(place, at), code, IsDay(at), Chance(code));
    }

    /// <summary>Warmest at 14:00, coldest at 2:00; colder away from the equator.</summary>
    private static double Temperature(WeatherPlace place, DateTimeOffset at) =>
        Math.Round(28 - Math.Abs(place.Latitude) / 3 + 5 * Math.Cos((at.TimeOfDay.TotalHours - 14) / 24 * 2 * Math.PI), 1);

    private static bool IsDay(DateTimeOffset at) => at.Hour is >= 6 and < 20;

    private static double Chance(int code) => code >= 50 ? 80 : 10;

    /// <summary>So two places don't have the same sky.</summary>
    private static int Shift(WeatherPlace place) => (int)Math.Abs(place.Longitude);
}
