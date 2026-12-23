using System.Globalization;
using System.Net;
using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Weather from Open-Meteo (open-meteo.com): no account or key, free for non-commercial use up to 10,000 requests a day,
/// data under CC BY 4.0, so it is named where the weather is set up. Its place search uses GeoNames. All it gets is the
/// coordinates of the place, or the name searched for.
/// </summary>
public sealed class OpenMeteoWeather : IWeatherSource, IDisposable
{
    public const int Hours = 24;
    public const int Days = 7;
    public const int MaxFound = 10;

    private const string ForecastUrl = "https://api.open-meteo.com/v1/forecast";
    private const string SearchUrl = "https://geocoding-api.open-meteo.com/v1/search";
    private const int MaxResponseBytes = 1024 * 1024;

    private readonly HttpClient _http;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 10 seconds when left out.</param>
    public OpenMeteoWeather(HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _http = new HttpClient(handler ?? new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
            // A server that runs for weeks notices when the service moves to another address.
            PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        })
        {
            Timeout = timeout ?? TimeSpan.FromSeconds(10),
            MaxResponseContentBufferSize = MaxResponseBytes,
        };
    }

    public void Dispose() => _http.Dispose();

    public Task<WeatherReport> GetAsync(WeatherPlace place, CancellationToken cancellationToken)
    {
        var where = string.Create(CultureInfo.InvariantCulture, $"latitude={place.Latitude:0.00}&longitude={place.Longitude:0.00}");
        var url = $"{ForecastUrl}?{where}" +
            "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m" +
            "&hourly=temperature_2m,weather_code,is_day,precipitation_probability" +
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
            $"&forecast_hours={Hours}&forecast_days={Days}&timezone=auto&timeformat=unixtime";
        return AskAsync(url, Report, cancellationToken);
    }

    public Task<IReadOnlyList<FoundPlace>> FindAsync(string name, string language, CancellationToken cancellationToken)
    {
        var url = $"{SearchUrl}?name={Uri.EscapeDataString(name)}&count={MaxFound}&language={Uri.EscapeDataString(language)}&format=json";
        return AskAsync(url, Places, cancellationToken);
    }

    /// <summary>Every way this can fail comes out as a <see cref="WeatherException"/>, except the caller's own cancellation.</summary>
    private async Task<T> AskAsync<T>(string url, Func<JsonElement, T> read, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await _http.GetAsync(url, cancellationToken);
            var body = await response.Content.ReadAsByteArrayAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                throw new WeatherException(response.StatusCode == HttpStatusCode.TooManyRequests
                    ? "Open-Meteo got too many requests from this network."
                    : $"Open-Meteo answered with an error ({(int)response.StatusCode}{Reason(body)}).");
            }

            using var json = JsonDocument.Parse(body);
            return read(json.RootElement);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            throw new WeatherException("Open-Meteo did not answer in time.", ex);
        }
        catch (HttpRequestException ex)
        {
            throw new WeatherException($"Open-Meteo can't be reached: {ex.Message.TrimEnd('.')}.", ex);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException or ArgumentOutOfRangeException)
        {
            throw new WeatherException("Open-Meteo's answer is not what DeskDash expects.", ex);
        }
    }

    /// <summary>": Latitude must be in range..." from { "error": true, "reason": "..." }; "" when it says none.</summary>
    private static string Reason(byte[] body)
    {
        try
        {
            using var json = JsonDocument.Parse(body);
            return Text(json.RootElement, "reason") is { } reason ? $": {reason.TrimEnd('.')}" : "";
        }
        catch (JsonException)
        {
            return "";
        }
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
