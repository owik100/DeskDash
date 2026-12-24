using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>What is the air's own; following, retries and the most places are the shared base's (WeatherProviderTests).</summary>
    public class AirProviderTests
    {
        private const string Krakow = "air.n50-06_e19-94.report";

        private readonly ManualTimeProvider _time = new();
        private readonly FakeWeatherSource _source;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly AirProvider _air;

        public AirProviderTests()
        {
            _source = new FakeWeatherSource(_time);
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _air = new AirProvider(_source, _store, _demand, _time, NullLogger<AirProvider>.Instance);
        }

        private Task<bool> Refresh() => _air.RefreshAsync(TestContext.Current.CancellationToken);

        [Fact]
        public void TheKeyOfTheAir_IsOfTheSamePlace()
        {
            WeatherPlace.TryParseAir(Krakow, out var place).Should().BeTrue();
            place.Should().Be(WeatherPlace.At(50.06, 19.94));
            place.AirKey.Should().Be(Krakow);
            DataKeys.IsValidKey(Krakow).Should().BeTrue();
            foreach (var other in new[] { "weather.n50-06_e19-94.report", "air.*", "air.krakow.report", "air.n90-01_e0-00.report", "air.weather.n50-06_e19-94.report", "air." })
            {
                WeatherPlace.TryParseAir(other, out _).Should().BeFalse(other);
            }
        }

        [Fact]
        public async Task AReport_IsPublished_WithTheTimeItWasFetched()
        {
            _source.FixedAir = _ => new AirReport("Europe/Warsaw", 31, 9.5, null, [new(_time.Now, 31), new(_time.Now.AddHours(1), null)]);
            _demand.Subscribe("phone", [Krakow]);

            await Refresh();

            var at = _time.Now.ToUnixTimeSeconds();
            var expected = JsonNode.Parse($$"""
                { "at": {{at}}, "zone": "Europe/Warsaw", "index": 31, "pm25": 9.5, "pm10": null,
                  "hours": [{ "at": {{at}}, "index": 31 }, { "at": {{at + 3600}}, "index": null }] }
                """);
            var json = _store.Get(Krakow)!.Value!.ToJsonString();
            JsonNode.DeepEquals(JsonNode.Parse(json), expected).Should().BeTrue(json);
        }

        [Fact]
        public async Task ItIsAskedForEveryHalfAnHour_AndOnlyWhileWatched()
        {
            _demand.Subscribe("phone", ["weather.n50-06_e19-94.report"]);
            await Refresh();
            _source.AirRequests.Should().Be(0, "only the weather is watched");

            _demand.Subscribe("phone", [Krakow]);
            await Refresh();
            _time.Advance(AirProvider.Interval - TimeSpan.FromSeconds(1));
            await Refresh();
            _source.AirRequests.Should().Be(1);
            _time.Advance(TimeSpan.FromSeconds(1));
            await Refresh();
            _source.AirRequests.Should().Be(2);
            _source.Requests.Should().Be(0);
        }

        [Fact]
        public async Task WithoutAnAnswer_TheLastReportStaysStale_ForThreeHours()
        {
            _demand.Subscribe("phone", [Krakow]);
            await Refresh();
            _source.FixedAir = _ => throw new WeatherException("No internet.");

            _time.Advance(AirProvider.MaxAge);
            await Refresh();
            _store.Get(Krakow)!.Stale.Should().BeTrue();
            _store.Get(Krakow)!.Value.Should().NotBeNull();

            _time.Advance(TimeSpan.FromSeconds(1));
            await Refresh();
            _store.Get(Krakow)!.Value.Should().BeNull();
        }
    }
}
