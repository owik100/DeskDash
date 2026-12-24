using System.Net;
using System.Text;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>The answers of Open-Meteo, as it gave them on 2026-12-23, shortened; nothing here goes to the internet.</summary>
    public class OpenMeteoWeatherTests
    {
        private const string Forecast = """
            {"latitude":52.23009,"longitude":21.017075,"utc_offset_seconds":3600,"timezone":"Europe/Warsaw","timezone_abbreviation":"GMT+1",
             "current":{"time":1798017300,"interval":900,"temperature_2m":5.4,"apparent_temperature":2.4,"relative_humidity_2m":94,"weather_code":51,"is_day":1,"wind_speed_10m":11.5,"wind_direction_10m":317},
             "hourly":{"time":[1798016400,1798038000],"temperature_2m":[5.4,null],"weather_code":[51,3],"is_day":[1,0],"precipitation_probability":[35,28]},
             "daily":{"time":[1797980400,1798066800],"weather_code":[53,55],"temperature_2m_max":[6.0,3.8],"temperature_2m_min":[3.8,-1.6],
                      "precipitation_probability_max":[52,95],"sunrise":[1798008229,null],"sunset":[1798035974,null]}}
            """;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private static readonly WeatherPlace Warsaw = WeatherPlace.At(52.23, 21.01);

        private static (OpenMeteoWeather Weather, Answering Handler) Create(string body, HttpStatusCode status = HttpStatusCode.OK)
        {
            var handler = new Answering((_, _) => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));
            return (new OpenMeteoWeather(handler), handler);
        }

        [Fact]
        public async Task TheForecast_IsRead_WithDaysInThePlacesOwnTime()
        {
            var (weather, handler) = Create(Forecast);

            var report = await weather.GetAsync(Warsaw, Ct);

            report.Zone.Should().Be("Europe/Warsaw");
            (report.Temperature, report.FeelsLike, report.Humidity, report.Wind, report.WindFrom, report.Code, report.IsDay)
                .Should().Be((5.4, 2.4, 94, 11.5, 317, 51, true));
            report.Hours.Should().Equal(
                new WeatherHour(DateTimeOffset.FromUnixTimeSeconds(1798016400), 5.4, 51, true, 35),
                new WeatherHour(DateTimeOffset.FromUnixTimeSeconds(1798038000), null, 3, false, 28));
            report.Days.Should().Equal(
                new WeatherDay(new DateOnly(2026, 12, 23), 53, 6, 3.8, 52, DateTimeOffset.FromUnixTimeSeconds(1798008229), DateTimeOffset.FromUnixTimeSeconds(1798035974)),
                new WeatherDay(new DateOnly(2026, 12, 24), 55, 3.8, -1.6, 95, null, null));

            var asked = handler.Asked.Single();
            asked.Host.Should().Be("api.open-meteo.com");
            asked.Scheme.Should().Be("https");
            asked.Query.Should().Contain("latitude=52.23&longitude=21.01&").And.Contain("timezone=auto").And.Contain("timeformat=unixtime");
        }

        [Theory]
        [InlineData("pl-PL")]
        [InlineData("en-US")]
        public async Task Coordinates_HaveADot_InAnyLanguageOfWindows(string culture)
        {
            var before = Thread.CurrentThread.CurrentCulture;
            try
            {
                Thread.CurrentThread.CurrentCulture = new(culture);
                var (weather, handler) = Create(Forecast);
                await weather.GetAsync(WeatherPlace.At(-33.87, -0.5), Ct);
                handler.Asked.Single().Query.Should().StartWith("?latitude=-33.87&longitude=-0.50&");
            }
            finally
            {
                Thread.CurrentThread.CurrentCulture = before;
            }
        }

        [Fact]
        public async Task TheAir_IsRead_FromItsOwnAddress()
        {
            var (weather, handler) = Create("""
                {"latitude":52.2,"longitude":21.0,"utc_offset_seconds":3600,"timezone":"Europe/Warsaw",
                 "current":{"time":1798120800,"interval":3600,"european_aqi":31,"pm2_5":9.5,"pm10":12.2},
                 "hourly":{"time":[1798120800,1798124400],"european_aqi":[31,null]}}
                """);

            var air = await weather.GetAirAsync(Warsaw, Ct);

            (air.Zone, air.Index, air.Pm25, air.Pm10).Should().Be(("Europe/Warsaw", 31, 9.5, 12.2));
            air.Hours.Should().Equal(
                new AirHour(DateTimeOffset.FromUnixTimeSeconds(1798120800), 31),
                new AirHour(DateTimeOffset.FromUnixTimeSeconds(1798124400), null));
            handler.Asked.Single().AbsoluteUri.Should().Be("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=52.23&longitude=21.01" +
                "&current=european_aqi,pm2_5,pm10&hourly=european_aqi&forecast_hours=24&timezone=auto&timeformat=unixtime");
        }

        [Fact]
        public async Task AnAnswerWithoutTheAir_IsAWeatherException()
        {
            var (weather, _) = Create("{}");
            var get = () => weather.GetAirAsync(Warsaw, Ct);
            await get.Should().ThrowAsync<WeatherException>();
        }

        [Fact]
        public async Task ADayAfterTheClocksChange_KeepsItsDate()
        {
            // Asked in summer time (+2 h) about 26 October 2026: its midnight is at +1 h, 23:00 UTC the day before.
            var midnight = new DateTimeOffset(2026, 10, 26, 0, 0, 0, TimeSpan.FromHours(1)).ToUnixTimeSeconds();
            var (weather, _) = Create($$$"""{"utc_offset_seconds":7200,"timezone":"Europe/Warsaw","current":{},"hourly":{"time":[]},"daily":{"time":[{{{midnight}}}]}}""");

            var report = await weather.GetAsync(Warsaw, Ct);

            report.Days.Single().Date.Should().Be(new DateOnly(2026, 10, 26));
            report.Temperature.Should().BeNull();
        }

        [Theory]
        [InlineData(1797980400, 1797980400)] // Longyearbyen in December: night all day
        [InlineData(1797937200, 1798023600)] // McMurdo in December: day all day
        public async Task WhereTheSunDoesNotRiseOrSet_ThereAreNoTimesForIt(long sunrise, long sunset)
        {
            var (weather, _) = Create($$$"""{"utc_offset_seconds":0,"timezone":"UTC","current":{},"hourly":{"time":[]},"daily":{"time":[{{{sunrise}}}],"sunrise":[{{{sunrise}}}],"sunset":[{{{sunset}}}]}}""");

            var day = (await weather.GetAsync(Warsaw, Ct)).Days.Single();

            day.Sunrise.Should().BeNull();
            day.Sunset.Should().BeNull();
        }

        [Fact]
        public async Task Places_AreFound_InTheLanguageAsked()
        {
            var (weather, handler) = Create("""
                {"results":[{"id":3094802,"name":"Kraków","latitude":50.06143,"longitude":19.93658,"country_code":"PL","country":"Polska","admin1":"Województwo małopolskie"},
                            {"id":1,"name":"Krak","latitude":4.2238,"longitude":96.3272}],"generationtime_ms":0.2}
                """);

            var found = await weather.FindAsync("krak & co", "pl", Ct);

            found.Should().Equal(
                new FoundPlace("Kraków", "Województwo małopolskie", "Polska", WeatherPlace.At(50.06, 19.94)),
                new FoundPlace("Krak", null, null, WeatherPlace.At(4.22, 96.33)));
            handler.Asked.Single().AbsoluteUri.Should().StartWith("https://geocoding-api.open-meteo.com/v1/search?name=krak%20%26%20co&").And.Contain("language=pl");
        }

        [Fact]
        public async Task NoSuchPlace_IsAnEmptyList() =>
            (await Create("""{"generationtime_ms":0.05}""").Weather.FindAsync("qqzz", "en", Ct)).Should().BeEmpty();

        [Theory]
        [InlineData(HttpStatusCode.BadRequest, """{"error":true,"reason":"Latitude is wrong."}""", "*(400: Latitude is wrong).")]
        [InlineData(HttpStatusCode.InternalServerError, "<html>", "*(500).")]
        [InlineData(HttpStatusCode.TooManyRequests, "{}", "*too many requests*")]
        [InlineData(HttpStatusCode.OK, "<html>Sign in to the Wi-Fi</html>", "*not what DeskDash expects*")]
        [InlineData(HttpStatusCode.OK, "[]", "*not what DeskDash expects*")]
        [InlineData(HttpStatusCode.OK, "{}", "*not what DeskDash expects*")]
        public async Task ABadAnswer_IsAWeatherException(HttpStatusCode status, string body, string message)
        {
            var get = () => Create(body, status).Weather.GetAsync(Warsaw, Ct);
            await get.Should().ThrowAsync<WeatherException>().WithMessage(message);
        }

        [Fact]
        public async Task NoInternet_AndNoAnswerInTime_AreWeatherExceptions()
        {
            var offline = () => new OpenMeteoWeather(new Answering((_, _) => throw new HttpRequestException("No such host is known."))).GetAsync(Warsaw, Ct);
            await offline.Should().ThrowAsync<WeatherException>().WithMessage("Open-Meteo can't be reached: No such host is known.");

            var slow = () => new OpenMeteoWeather(Never(), TimeSpan.FromMilliseconds(50)).GetAsync(Warsaw, Ct);
            await slow.Should().ThrowAsync<WeatherException>().WithMessage("*in time*");
        }

        [Fact]
        public async Task TheServerStopping_IsACancellation_NotAFailure()
        {
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            var asking = new OpenMeteoWeather(Never()).GetAsync(Warsaw, stop.Token);
            await stop.CancelAsync();

            var wait = () => asking;
            await wait.Should().ThrowAsync<OperationCanceledException>();
        }

        private static Answering Never() => new(async (_, ct) =>
        {
            await Task.Delay(Timeout.Infinite, ct);
            throw new InvalidOperationException();
        });

        private sealed class Answering(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> answer) : HttpMessageHandler
        {
            public List<Uri> Asked { get; } = [];

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Asked.Add(request.RequestUri!);
                return answer(request, cancellationToken);
            }
        }
    }
}
