using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DeskDash.Core.Platform;

/// <summary>Weather from the internet: the forecast and the air of a place, and places by name.</summary>
public interface IWeatherSource
{
    /// <summary>The weather now, the next hours and days. Throws <see cref="WeatherException"/> when there is no answer.</summary>
    Task<WeatherReport> GetAsync(WeatherPlace place, CancellationToken cancellationToken);

    /// <summary>How clean the air is now and in the next hours. Throws <see cref="WeatherException"/> when there is no answer.</summary>
    Task<AirReport> GetAirAsync(WeatherPlace place, CancellationToken cancellationToken);

    /// <summary>
    /// Places with this name, the best match first; empty when there is none. Throws <see cref="WeatherException"/> when
    /// there is no answer.
    /// </summary>
    /// <param name="language">Two letters ("pl"): the names come in it where they are known.</param>
    Task<IReadOnlyList<FoundPlace>> FindAsync(string name, string language, CancellationToken cancellationToken);
}

/// <summary>The weather service gave no usable answer; the message says why, for the log and the panel.</summary>
public sealed class WeatherException(string message, Exception? inner = null) : OnlineException(message, inner);

/// <param name="Region">E.g. the voivodeship or state; null when not known.</param>
public sealed record FoundPlace(string Name, string? Region, string? Country, WeatherPlace Place);

/// <summary>
/// A place on the map to a hundredth of a degree (about a kilometer: enough for a forecast). Its data key carries it,
/// "weather.n50-06_e19-94.report" for 50.06° N, 19.94° E, so a widget needs nothing set up on the server, and two
/// widgets with the same city share one key.
/// </summary>
public readonly partial record struct WeatherPlace
{
    private const string Prefix = "weather.";
    private const string Suffix = ".report";
    private const string AirPrefix = "air.";

    private readonly int _latitude;
    private readonly int _longitude;

    private WeatherPlace(int latitude, int longitude)
    {
        _latitude = latitude;
        _longitude = longitude;
    }

    public double Latitude => _latitude / 100.0;

    public double Longitude => _longitude / 100.0;

    /// <summary>The data key of its weather.</summary>
    public string Key => string.Create(CultureInfo.InvariantCulture,
        $"{Prefix}{(_latitude < 0 ? 's' : 'n')}{Part(_latitude)}_{(_longitude < 0 ? 'w' : 'e')}{Part(_longitude)}{Suffix}");

    /// <summary>The data key of its air, "air.n50-06_e19-94.report".</summary>
    public string AirKey => AirPrefix + Key[Prefix.Length..];

    /// <summary>Rounds the coordinates; throws when they are not on the map.</summary>
    public static WeatherPlace At(double latitude, double longitude)
    {
        if (!(Math.Abs(latitude) <= 90))
        {
            throw new ArgumentOutOfRangeException(nameof(latitude), latitude, "Must be from -90 to 90");
        }

        if (!(Math.Abs(longitude) <= 180))
        {
            throw new ArgumentOutOfRangeException(nameof(longitude), longitude, "Must be from -180 to 180");
        }

        return new((int)Math.Round(latitude * 100, MidpointRounding.AwayFromZero), (int)Math.Round(longitude * 100, MidpointRounding.AwayFromZero));
    }

    /// <summary>The place of a weather key; false for any other key, and for a place written in another way than <see cref="Key"/> does.</summary>
    public static bool TryParse(string key, out WeatherPlace place)
    {
        place = default;
        var match = KeyRegex().Match(key);
        if (!match.Success)
        {
            return false;
        }

        var latitude = Hundredths(match, 2);
        var longitude = Hundredths(match, 5);
        if (latitude > 9000 || longitude > 18000)
        {
            return false;
        }

        place = new(match.Groups[1].Value == "s" ? -latitude : latitude, match.Groups[4].Value == "w" ? -longitude : longitude);
        return place.Key == key;
    }

    /// <summary>The place of an air key; false for any other key.</summary>
    public static bool TryParseAir(string key, out WeatherPlace place)
    {
        place = default;
        return key.StartsWith(AirPrefix, StringComparison.Ordinal) && TryParse(Prefix + key[AirPrefix.Length..], out place);
    }

    private static string Part(int hundredths) =>
        string.Create(CultureInfo.InvariantCulture, $"{Math.Abs(hundredths) / 100}-{Math.Abs(hundredths) % 100:00}");

    private static int Hundredths(Match match, int group) =>
        int.Parse(match.Groups[group].Value + match.Groups[group + 1].Value, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^weather\.([ns])([0-9]{1,2})-([0-9]{2})_([ew])([0-9]{1,3})-([0-9]{2})\.report\z")]
    private static partial Regex KeyRegex();
}

/// <summary>
/// The weather of a place. Temperatures in °C, wind in km/h, chances in percent, codes as the WMO numbers them
/// (0 clear, 61 rain, 95 thunderstorm...); a value the service left out is null.
/// </summary>
/// <param name="Zone">The place's time zone, "Europe/Warsaw": the hours, sunrise and sunset are shown in it.</param>
/// <param name="WindFrom">Where the wind blows from, in degrees: 0 north, 90 east.</param>
/// <param name="IsDay">Whether the sun is up there.</param>
public sealed record WeatherReport(
    string Zone,
    double? Temperature,
    double? FeelsLike,
    double? Humidity,
    double? Wind,
    double? WindFrom,
    int? Code,
    bool IsDay,
    IReadOnlyList<WeatherHour> Hours,
    IReadOnlyList<WeatherDay> Days)
{
    /// <summary>The value of the place's data key; times are Unix seconds.</summary>
    /// <param name="at">When the report was fetched.</param>
    public JsonObject ToJson(DateTimeOffset at) => new()
    {
        ["at"] = at.ToUnixTimeSeconds(),
        ["zone"] = Zone,
        ["temp"] = Temperature,
        ["feels"] = FeelsLike,
        ["humidity"] = Humidity,
        ["wind"] = Wind,
        ["windFrom"] = WindFrom,
        ["code"] = Code,
        ["day"] = IsDay,
        ["hours"] = new JsonArray([.. Hours.Select(h => new JsonObject
        {
            ["at"] = h.At.ToUnixTimeSeconds(),
            ["temp"] = h.Temperature,
            ["code"] = h.Code,
            ["day"] = h.IsDay,
            ["chance"] = h.PrecipitationChance,
        })]),
        ["days"] = new JsonArray([.. Days.Select(d => new JsonObject
        {
            ["date"] = d.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["code"] = d.Code,
            ["max"] = d.Highest,
            ["min"] = d.Lowest,
            ["chance"] = d.PrecipitationChance,
            ["sunrise"] = d.Sunrise?.ToUnixTimeSeconds(),
            ["sunset"] = d.Sunset?.ToUnixTimeSeconds(),
        })]),
    };
}

/// <param name="At">The start of the hour.</param>
public sealed record WeatherHour(DateTimeOffset At, double? Temperature, int? Code, bool IsDay, double? PrecipitationChance);

/// <param name="Date">The day in the place's time zone.</param>
/// <param name="Sunrise">Null, like the sunset, where the sun does not rise or does not set that day.</param>
public sealed record WeatherDay(
    DateOnly Date, int? Code, double? Highest, double? Lowest, double? PrecipitationChance, DateTimeOffset? Sunrise, DateTimeOffset? Sunset);

/// <summary>The air of a place; a value the service left out is null.</summary>
/// <param name="Zone">The place's time zone, "Europe/Warsaw": the hours are shown in it.</param>
/// <param name="Index">
/// The European air quality index now: up to 20 good, 40 fair, 60 moderate, 80 poor, 100 very poor, above it extremely
/// poor. It is the worst of its pollutants, so it can be high while the dust is low.
/// </param>
/// <param name="Pm25">Fine dust in µg/m³.</param>
/// <param name="Pm10">Coarser dust in µg/m³.</param>
/// <param name="Hours">The forecast, from the hour now.</param>
public sealed record AirReport(string Zone, double? Index, double? Pm25, double? Pm10, IReadOnlyList<AirHour> Hours)
{
    /// <summary>The value of the place's data key; times are Unix seconds.</summary>
    /// <param name="at">When the report was fetched.</param>
    public JsonObject ToJson(DateTimeOffset at) => new()
    {
        ["at"] = at.ToUnixTimeSeconds(),
        ["zone"] = Zone,
        ["index"] = Index,
        ["pm25"] = Pm25,
        ["pm10"] = Pm10,
        ["hours"] = new JsonArray([.. Hours.Select(h => new JsonObject
        {
            ["at"] = h.At.ToUnixTimeSeconds(),
            ["index"] = h.Index,
        })]),
    };
}

/// <param name="At">The start of the hour.</param>
public sealed record AirHour(DateTimeOffset At, double? Index);
