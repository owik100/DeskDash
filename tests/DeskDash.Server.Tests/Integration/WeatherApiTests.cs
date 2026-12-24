using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Weather through the whole server, on the fake platform: nothing is asked on the internet.</summary>
    public sealed class WeatherApiTests : IAsyncDisposable
    {
        private const string Krakow = "weather.n50-06_e19-94.report";

        private readonly FakeServerFactory _server = new();

        private FakeWeatherSource Weather => _server.Services.GetRequiredService<FakeWeatherSource>();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        [Fact]
        public async Task TheFirstAnswer_KnowsThePlace_AndTheWeatherFollows()
        {
            using var client = _server.CreateDeviceClient();

            var first = JsonNode.Parse(await client.GetStringAsync($"/api/data?keys={Krakow}", Ct))!;
            first["unknown"].Should().BeNull();
            first["values"]!.AsObject().ContainsKey(Krakow).Should().BeTrue();

            var values = await _server.WaitForDataAsync(Krakow, v => v[Krakow]?["v"] is not null);
            values[Krakow]!["v"]!["days"]!.AsArray().Should().HaveCount(7);
            values[Krakow]!["v"]!["hours"]!.AsArray().Should().HaveCount(24);
            Weather.Requests.Should().Be(1);
        }

        [Fact]
        public async Task ASubscription_StartsTheWeather_WithoutALookWaitedFor()
        {
            _ = _server.Services;
            await Task.Delay(300, Ct);
            Weather.Requests.Should().Be(0, "nobody watches it");

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", [Krakow]);

            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (_server.Store.Get(Krakow)?.Value is null)
            {
                DateTime.UtcNow.Should().BeBefore(deadline);
                await Task.Delay(50, Ct);
            }
        }

        [Fact]
        public async Task TheAirOfAPlace_ComesUnderItsOwnKey_WithoutAskingForItsWeather()
        {
            const string Air = "air.n50-06_e19-94.report";
            var values = await _server.WaitForDataAsync(Air, v => v[Air]?["v"] is not null);

            values[Air]!["v"]!["hours"]!.AsArray().Should().HaveCount(24);
            Weather.AirRequests.Should().Be(1);
            Weather.Requests.Should().Be(0);
            (await _server.CreateDeviceClient().GetStringAsync("/api/catalog", Ct)).Should().NotContain("\"air.");
        }

        [Fact]
        public async Task TheCatalog_DoesNotListPlaces()
        {
            await _server.WaitForDataAsync(Krakow, v => v[Krakow]?["v"] is not null);

            var catalog = await _server.CreateDeviceClient().GetStringAsync("/api/catalog", Ct);

            catalog.Should().Contain("cpu.usage").And.NotContain("weather.");
        }

        [Fact]
        public async Task Places_AreFoundByName_WithTheirKeys()
        {
            using var admin = Admin();

            var found = JsonNode.Parse(await admin.GetStringAsync("/api/admin/weather/places?name=%20krak%20&lang=pl", Ct))!.AsArray();

            found.Should().ContainSingle();
            found[0]!["name"]!.GetValue<string>().Should().Be("Kraków");
            found[0]!["country"]!.GetValue<string>().Should().Be("Poland");
            found[0]!["key"]!.GetValue<string>().Should().Be(Krakow);
        }

        [Theory]
        [InlineData("")]
        [InlineData("?name=k")]
        [InlineData("?name=qqzz")]
        public async Task TooShortOrUnknownNames_FindNothing(string query)
        {
            using var admin = Admin();
            (await admin.GetStringAsync("/api/admin/weather/places" + query, Ct)).Should().Be("[]");
        }

        [Fact]
        public async Task ATooLongName_IsRefused()
        {
            using var admin = Admin();
            (await admin.GetAsync("/api/admin/weather/places?name=" + new string('a', 101), Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        [Fact]
        public async Task WithoutTheInternet_TheSearchSaysSo()
        {
            await using var offline = _server.WithWebHostBuilder(b => Microsoft.AspNetCore.TestHost.WebHostBuilderExtensions.ConfigureTestServices(b,
                s => s.AddSingleton<IWeatherSource, Offline>()));
            using var admin = offline.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(offline);

            var response = await admin.GetAsync("/api/admin/weather/places?name=krak", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadGateway);
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!["error"]!.GetValue<string>().Should().Be("No internet.");
        }

        [Fact]
        public async Task TheSearch_IsForThePanelOnly()
        {
            using var phone = _server.CreateDeviceClient();
            (await phone.GetAsync("/api/admin/weather/places?name=krak", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        private sealed class Offline : IWeatherSource
        {
            public Task<WeatherReport> GetAsync(WeatherPlace place, CancellationToken cancellationToken) => throw new WeatherException("No internet.");

            public Task<AirReport> GetAirAsync(WeatherPlace place, CancellationToken cancellationToken) => throw new WeatherException("No internet.");

            public Task<IReadOnlyList<FoundPlace>> FindAsync(string name, string language, CancellationToken cancellationToken) => throw new WeatherException("No internet.");
        }
    }
}
