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
    public class WeatherPlaceTests
    {
        [Theory]
        [InlineData(50.06143, 19.93658, "weather.n50-06_e19-94.report")]
        [InlineData(-33.8688, 151.2093, "weather.s33-87_e151-21.report")]
        [InlineData(51.508, -0.126, "weather.n51-51_w0-13.report")]
        [InlineData(-0.004, -0.004, "weather.n0-00_e0-00.report")]
        [InlineData(90, -180, "weather.n90-00_w180-00.report")]
        public void Key_CarriesTheRoundedCoordinates_AndReadsBack(double latitude, double longitude, string key)
        {
            var place = WeatherPlace.At(latitude, longitude);

            place.Key.Should().Be(key);
            DataKeys.IsValidKey(key).Should().BeTrue();
            WeatherPlace.TryParse(key, out var read).Should().BeTrue();
            read.Should().Be(place);
            read.Latitude.Should().BeApproximately(latitude, 0.0051);
            read.Longitude.Should().BeApproximately(longitude, 0.0051);
        }

        [Theory]
        [InlineData("cpu.usage")]
        [InlineData("weather.*")]
        [InlineData("weather.krakow.report")]
        [InlineData("weather.n50-06_e19-94")]
        [InlineData("weather.n50-06_e19-94.report.x")]
        [InlineData("weather.n50-6_e19-94.report")]
        [InlineData("weather.n05-06_e19-94.report")]
        [InlineData("weather.s0-00_e0-00.report")]
        [InlineData("weather.n90-01_e0-00.report")]
        [InlineData("weather.n0-00_e180-01.report")]
        [InlineData("weather.n50-06_e19-94.report\n")]
        public void OtherKeys_AndOtherWaysToWriteAPlace_AreNotPlaces(string key) =>
            WeatherPlace.TryParse(key, out _).Should().BeFalse();

        [Theory]
        [InlineData(90.1, 0)]
        [InlineData(0, -180.1)]
        [InlineData(double.NaN, 0)]
        public void CoordinatesOffTheMap_AreRefused(double latitude, double longitude)
        {
            var at = () => WeatherPlace.At(latitude, longitude);
            at.Should().Throw<ArgumentOutOfRangeException>();
        }
    }

    public class WeatherProviderTests
    {
        private const string Krakow = "weather.n50-06_e19-94.report";
        private const string Tokyo = "weather.n35-69_e139-69.report";

        private readonly ManualTimeProvider _time = new();
        private readonly FakeWeatherSource _source;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly WeatherProvider _weather;

        public WeatherProviderTests()
        {
            _source = new FakeWeatherSource(_time);
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _weather = new WeatherProvider(_source, _store, _demand, _time, NullLogger<WeatherProvider>.Instance);
        }

        private Task<bool> Refresh() => _weather.RefreshAsync(TestContext.Current.CancellationToken);

        private void Fails() => _source.Fixed = _ => throw new WeatherException("No internet.");

        private static WeatherReport Report(double temperature) =>
            new("Europe/Warsaw", temperature, null, 80, 5, 90, 61, true, [], []);

        [Fact]
        public async Task NobodyWatching_NothingIsAsked()
        {
            _demand.Subscribe("phone", ["cpu.usage", "weather.*"]);

            (await Refresh()).Should().BeFalse();

            _source.Requests.Should().Be(0);
            _store.Keys.Should().BeEmpty();
        }

        [Fact]
        public void Follow_GivesAWatchedPlaceItsKey_WithoutAValueYet()
        {
            _demand.Subscribe("phone", [Krakow]);

            _weather.Follow().Should().BeTrue();

            _store.Get(Krakow).Should().Be(DataValue.Empty);
            _store.GetInfo(Krakow)!.Listed.Should().BeFalse("the catalog has nothing to choose there");
            _source.Requests.Should().Be(0);
        }

        [Fact]
        public async Task AReport_IsPublished_WithTheTimeItWasFetched()
        {
            _source.Fixed = _ => Report(4.5) with
            {
                Hours = [new(_time.Now, 4.5, 61, true, 80)],
                Days = [new(new DateOnly(2026, 12, 3), 61, 6, -1.5, 90, _time.Now.AddHours(-5), null)],
            };
            _demand.Subscribe("phone", [Krakow]);

            await Refresh();

            var at = _time.Now.ToUnixTimeSeconds();
            var expected = JsonNode.Parse($$"""
                {
                  "at": {{at}}, "zone": "Europe/Warsaw", "temp": 4.5, "feels": null, "humidity": 80, "wind": 5, "windFrom": 90, "code": 61, "day": true,
                  "hours": [{ "at": {{at}}, "temp": 4.5, "code": 61, "day": true, "chance": 80 }],
                  "days": [{ "date": "2026-12-03", "code": 61, "max": 6, "min": -1.5, "chance": 90, "sunrise": {{at - 18000}}, "sunset": null }]
                }
                """);
            JsonNode.DeepEquals(JsonNode.Parse(_store.Get(Krakow)!.Value!.ToJsonString()), expected).Should().BeTrue(_store.Get(Krakow)!.Value!.ToJsonString());
        }

        [Fact]
        public async Task APlace_IsAskedOnceForAllWhoWatchIt_AndAgainAfter15Minutes()
        {
            _demand.Subscribe("phone", [Krakow]);
            _demand.Subscribe("tablet", [Krakow, Tokyo]);
            await Refresh();
            _source.Requests.Should().Be(2);

            _time.Advance(WeatherProvider.Interval - TimeSpan.FromSeconds(1));
            await Refresh();
            _source.Requests.Should().Be(2);

            _time.Advance(TimeSpan.FromSeconds(1));
            await Refresh();
            _source.Requests.Should().Be(4);
        }

        [Fact]
        public async Task BackOnThePageSoon_TheReportIsStillThere_AndNothingIsAsked()
        {
            _demand.Subscribe("phone", [Krakow]);
            await Refresh();
            _demand.RemoveClient("phone");
            _time.Advance(TimeSpan.FromMinutes(5));
            (await Refresh()).Should().BeFalse();

            _demand.Subscribe("phone", [Krakow]);
            await Refresh();

            _source.Requests.Should().Be(1);
            _store.Get(Krakow)!.Value.Should().NotBeNull();
            _store.Get(Krakow)!.Stale.Should().BeFalse();
        }

        [Fact]
        public async Task WithoutAnAnswer_TheLastReportStaysStale_AndIsTriedLessAndLessOften()
        {
            _source.Fixed = _ => Report(7);
            _demand.Subscribe("phone", [Krakow]);
            await Refresh();
            Fails();

            var tries = new List<int>();
            for (var minute = 1; minute <= 60; minute++)
            {
                _time.Advance(TimeSpan.FromMinutes(1));
                var before = _source.Requests;
                await Refresh();
                if (_source.Requests > before)
                {
                    tries.Add(minute);
                }
            }

            tries.Should().Equal(15, 16, 18, 22, 30, 45, 60);
            _store.Get(Krakow)!.Stale.Should().BeTrue();
            _store.Get(Krakow)!.Value!["temp"]!.GetValue<double>().Should().Be(7);

            _source.Fixed = _ => Report(9);
            _time.Advance(WeatherProvider.Interval);
            await Refresh();
            _store.Get(Krakow)!.Stale.Should().BeFalse();
            _store.Get(Krakow)!.Value!["temp"]!.GetValue<double>().Should().Be(9);
        }

        [Fact]
        public async Task AReportOlderThanThreeHours_IsDropped_AlsoWhenNobodyWatchedMeanwhile()
        {
            _demand.Subscribe("phone", [Krakow, Tokyo]);
            await Refresh();
            _demand.Unsubscribe("phone", [Tokyo]);
            Fails();

            _time.Advance(WeatherProvider.MaxAge);
            await Refresh();
            _store.Get(Krakow)!.Value.Should().NotBeNull();

            _time.Advance(TimeSpan.FromSeconds(1));
            _demand.Subscribe("phone", [Tokyo]);
            _weather.Follow();

            _store.Get(Krakow)!.Value.Should().BeNull();
            _store.Get(Tokyo)!.Value.Should().BeNull("the client that just subscribed must not see it for a moment");
        }

        [Fact]
        public async Task OnePlaceFailing_DoesNotTouchTheOthers()
        {
            _source.Fixed = place => place.Key == Krakow ? throw new InvalidOperationException("A mistake") : Report(20);
            _demand.Subscribe("phone", [Krakow, Tokyo]);

            await Refresh();

            _store.Get(Krakow)!.Value.Should().BeNull();
            _store.Get(Tokyo)!.Value!["temp"]!.GetValue<double>().Should().Be(20);
        }

        [Fact]
        public async Task TheClockSetBack_DoesNotStopTheWeather()
        {
            _demand.Subscribe("phone", [Krakow]);
            await Refresh();

            _time.Advance(TimeSpan.FromDays(-1));
            await Refresh();

            _source.Requests.Should().Be(2);
        }

        [Fact]
        public async Task OneMoreThanTheMost_TakesTheRoomOfAPlaceNobodyWatches()
        {
            var keys = Enumerable.Range(0, WeatherProvider.MaxPlaces + 1).Select(i => WeatherPlace.At(i, 0).Key).ToList();
            _demand.Subscribe("phone", keys);
            await Refresh();
            _store.Keys.Should().HaveCount(WeatherProvider.MaxPlaces);
            var without = keys.Single(key => _store.Get(key) is null);

            var gone = keys.First(key => key != without);
            _demand.Unsubscribe("phone", [gone]);
            await Refresh();

            _store.Get(gone).Should().BeNull();
            _store.Get(without)!.Value.Should().NotBeNull();
            _source.Requests.Should().Be(WeatherProvider.MaxPlaces + 1);
        }
    }
}
