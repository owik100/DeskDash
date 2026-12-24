using System.Globalization;
using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Weather and air quality from Open-Meteo (open-meteo.com): no account or key, free for non-commercial use up to 10,000 requests a day,
/// data under CC BY 4.0, so it is named where the weather is set up. Its air quality is that of the Copernicus service (CAMS); its place search uses GeoNames. All it gets is the
/// coordinates of the place, or the name searched for.
/// </summary>
public sealed class OpenMeteoWeather : IWeatherSource, IDisposable
{
    public const int Hours = 24;
    public const int Days = 7;
    public const int MaxFound = 10;

    private const string ForecastUrl = "https://api.open-meteo.com/v1/forecast";
    private const string AirUrl = "https://air-quality-api.open-meteo.com/v1/air-quality";
    private const string SearchUrl = "https://geocoding-api.open-meteo.com/v1/search";

    private readonly WebService _service;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 10 seconds when left out.</param>
    public OpenMeteoWeather(HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _service = new WebService("Open-Meteo", "reason", (message, inner) => new WeatherException(message, inner), handler, timeout);
    }

    public void Dispose() => _service.Dispose();

    public Task<WeatherReport> GetAsync(WeatherPlace place, CancellationToken cancellationToken)
    {
        var url = $"{ForecastUrl}?{Where(place)}" +
            "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m" +
            "&hourly=temperature_2m,weather_code,is_day,precipitation_probability" +
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
            $"&forecast_hours={Hours}&forecast_days={Days}&timezone=auto&timeformat=unixtime";
        return _service.AskAsync(url, Report, cancellationToken);
    }

    public Task<AirReport> GetAirAsync(WeatherPlace place, CancellationToken cancellationToken)
    {
        var url = $"{AirUrl}?{Where(place)}&current=european_aqi,pm2_5,pm10&hourly=european_aqi" +
            $"&forecast_hours={Hours}&timezone=auto&timeformat=unixtime";
        return _service.AskAsync(url, Air, cancellationToken);
    }

    public Task<IReadOnlyList<FoundPlace>> FindAsync(string name, string language, CancellationToken cancellationToken)
    {
        var url = $"{SearchUrl}?name={Uri.EscapeDataString(name)}&count={MaxFound}&language={Uri.EscapeDataString(language)}&format=json";
        return _service.AskAsync(url, Places, cancellationToken);
    }

    private static string Where(WeatherPlace place) =>
        string.Create(CultureInfo.InvariantCulture, $"latitude={place.Latitude:0.00}&longitude={place.Longitude:0.00}");

    private static AirReport Air(JsonElement root)
    {
        var current = root.GetProperty("current");
        var hourly = root.GetProperty("hourly");
        return new AirReport(
            Text(root, "timezone") ?? "UTC",
            Number(current, "european_aqi"),
            Number(current, "pm2_5"),
            Number(current, "pm10"),
            Times(hourly).Select((at, i) => new AirHour(at, Item(hourly, "european_aqi", i))).ToList());
    }

    private static WeatherReport Report(JsonElement root)
    {
        var current = root.GetProperty("current");
        var hourly = root.GetProperty("hourly");
        var daily = root.GetProperty("daily");
        var offset = root.GetProperty("utc_offset_seconds").GetInt32();

        var hours = Times(hourly).Select((at, i) => new WeatherHour(
            at,
            Item(hourly, "temperature_2m", i),
            Code(Item(hourly, "weather_code", i)),
            Item(hourly, "is_day", i) != 0,
            Item(hourly, "precipitation_probability", i))).ToList();

        // A day comes as its midnight there. Its noon is asked for the date: the offset is today's, and a day after the
        // clocks change starts an hour off.
        var days = Times(daily).Select((at, i) =>
        {
            var (sunrise, sunset) = Sun(Item(daily, "sunrise", i), Item(daily, "sunset", i));
            return new WeatherDay(
                DateOnly.FromDateTime(at.UtcDateTime.AddSeconds(offset).AddHours(12)),
                Code(Item(daily, "weather_code", i)),
                Item(daily, "temperature_2m_max", i),
                Item(daily, "temperature_2m_min", i),
                Item(daily, "precipitation_probability_max", i),
                sunrise,
                sunset);
        }).ToList();

        return new WeatherReport(
            Text(root, "timezone") ?? "UTC",
            Number(current, "temperature_2m"),
            Number(current, "apparent_temperature"),
            Number(current, "relative_humidity_2m"),
            Number(current, "wind_speed_10m"),
            Number(current, "wind_direction_10m"),
            Code(Number(current, "weather_code")),
            Number(current, "is_day") != 0,
            hours,
            days);
    }

    private static IReadOnlyList<FoundPlace> Places(JsonElement root)
    {
        // Without a match there is no "results" at all.
        if (!root.TryGetProperty("results", out var results))
        {
            return [];
        }

        return results.EnumerateArray()
            .Select(r => new FoundPlace(
                r.GetProperty("name").GetString() ?? "",
                Text(r, "admin1"),
                Text(r, "country"),
                WeatherPlace.At(r.GetProperty("latitude").GetDouble(), r.GetProperty("longitude").GetDouble())))
            .Where(p => p.Name.Length > 0)
            .ToList();
    }

    private static IEnumerable<DateTimeOffset> Times(JsonElement part) =>
        part.GetProperty("time").EnumerateArray().Select(t => DateTimeOffset.FromUnixTimeSeconds(t.GetInt64()));

    /// <summary>The i-th value of a list; null when it has none there.</summary>
    private static double? Item(JsonElement part, string name, int i) =>
        part.TryGetProperty(name, out var list) && list.ValueKind == JsonValueKind.Array && i < list.GetArrayLength() &&
        list[i].ValueKind == JsonValueKind.Number ? list[i].GetDouble() : null;

    private static double? Number(JsonElement part, string name) =>
        part.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetDouble() : null;

    private static string? Text(JsonElement part, string name) =>
        part.ValueKind == JsonValueKind.Object && part.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int? Code(double? value) => value is { } code ? (int)code : null;

    /// <summary>
    /// Near the poles the sun may not rise or set that day: the service then gives midnight for both (a day of no length)
    /// or two midnights (a day of 24 hours), which are no times to show.
    /// </summary>
    private static (DateTimeOffset? Sunrise, DateTimeOffset? Sunset) Sun(double? sunrise, double? sunset) =>
        sunset - sunrise is > 0 and < 86400
            ? (DateTimeOffset.FromUnixTimeSeconds((long)sunrise!), DateTimeOffset.FromUnixTimeSeconds((long)sunset!))
            : (null, null);
}
