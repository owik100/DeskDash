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
    public class RatePairTests
    {
        [Theory]
        [InlineData("currency.eur_pln.rate", false, "EUR", "PLN")]
        [InlineData("currency.isk_ron.rate", false, "ISK", "RON")]
        [InlineData("crypto.bitcoin_usd.rate", true, "bitcoin", "USD")]
        [InlineData("crypto.usd-coin_pln.rate", true, "usd-coin", "PLN")]
        [InlineData("crypto.0x_eur.rate", true, "0x", "EUR")]
        public void AKey_CarriesThePair_AndIsWrittenBackTheSame(string key, bool isCoin, string @base, string quote)
        {
            DataKeys.IsValidKey(key).Should().BeTrue();
            RatePair.TryParse(key, out var pair).Should().BeTrue();
            (pair.IsCoin, pair.Base, pair.Quote, pair.Key).Should().Be((isCoin, @base, quote, key));
        }

        [Theory]
        [InlineData("cpu.usage")]
        [InlineData("currency.*")]
        [InlineData("currency.eur_pln")]
        [InlineData("currency.eur_pln.rate.x")]
        [InlineData("currency.eur_pln.rate\n")]
        [InlineData("currency.EUR_PLN.rate")]
        [InlineData("currency.eur_eur.rate")]
        [InlineData("currency.eur_xxx.rate")]
        [InlineData("currency.xxx_eur.rate")]
        [InlineData("currency.bitcoin_pln.rate")]
        [InlineData("crypto.bitcoin_xxx.rate")]
        [InlineData("crypto.bitcoin_ron.rate")]
        [InlineData("crypto._pln.rate")]
        [InlineData("crypto.bit_coin_pln.rate")]
        public void OtherKeys_AndCurrenciesWithoutRates_AreNotPairs(string key) =>
            RatePair.TryParse(key, out _).Should().BeFalse();
    }

    public class CoinYearTests
    {
        [Fact]
        public void OnlyACoin_HasAKeyForItsYear()
        {
            RatePair.TryParseYear("crypto.bitcoin_pln.year", out var pair).Should().BeTrue();
            (pair.Key, pair.YearKey).Should().Be(("crypto.bitcoin_pln.rate", "crypto.bitcoin_pln.year"));
            foreach (var other in new[] { "crypto.bitcoin_pln.rate", "currency.eur_pln.year", "crypto.bitcoin_ron.year", "crypto.*", ".year" })
            {
                RatePair.TryParseYear(other, out _).Should().BeFalse(other);
            }
        }

        [Fact]
        public async Task Years_AreFetchedOneInARefresh_AndOneThatFailsDoesNotHoldTheOthers()
        {
            var time = new ManualTimeProvider();
            var source = new FakeRatesSource(time);
            var store = new DataStore(time);
            var demand = new DemandTracker(time);
            var years = new CoinYearProvider(source, store, demand, time, NullLogger<CoinYearProvider>.Instance);
            string[] keys = ["crypto.no-such-coin_pln.year", "crypto.bitcoin_pln.year", "crypto.ethereum_pln.year"];
            demand.Subscribe("phone", keys);

            for (var i = 1; i <= 3; i++)
            {
                await years.RefreshAsync(TestContext.Current.CancellationToken);
                source.Requests.Should().Be(i);
            }

            store.Get(keys[0])!.Value.Should().BeNull();
            foreach (var key in keys[1..])
            {
                var year = store.Get(key)!.Value!;
                year["days"]!.GetValue<int>().Should().Be(365);
                year["history"]!.AsArray().Should().HaveCount(366);
            }

            await years.RefreshAsync(TestContext.Current.CancellationToken);
            source.Requests.Should().Be(3, "nothing is due before the one that failed is tried again");
        }
    }

    public class RatesProvidersTests
    {
        private const string EurPln = "currency.eur_pln.rate";
        private const string UsdPln = "currency.usd_pln.rate";
        private const string BtcPln = "crypto.bitcoin_pln.rate";
        private const string EthPln = "crypto.ethereum_pln.rate";
        private const string BtcUsd = "crypto.bitcoin_usd.rate";

        private readonly ManualTimeProvider _time = new();
        private readonly FakeRatesSource _source;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly CurrencyProvider _currencies;
        private readonly CoinProvider _coins;

        public RatesProvidersTests()
        {
            _source = new FakeRatesSource(_time);
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _currencies = new CurrencyProvider(_source, _store, _demand, _time, NullLogger<CurrencyProvider>.Instance);
            _coins = new CoinProvider(_source, _store, _demand, _time, NullLogger<CoinProvider>.Instance);
        }

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private static RateReport Report(double rate) => new("X", "X", rate, null, null, [], 7);

        [Fact]
        public async Task ARate_IsPublished_WithItsDayAndHistory()
        {
            _source.Fixed = _ => new("EUR", "Euro", 4.4325, -0.029, new DateOnly(2026, 12, 23), [4.4253, 4.4338, 4.4325], 30);
            _demand.Subscribe("phone", [EurPln]);

            await _currencies.RefreshAsync(Ct);

            var value = _store.Get(EurPln)!.Value!.ToJsonString();
            var expected = JsonNode.Parse($$"""
                { "at": {{_time.Now.ToUnixTimeSeconds()}}, "base": "EUR", "name": "Euro", "quote": "PLN", "rate": 4.4325, "change": -0.029, "weekChange": null,
                  "date": "2026-12-23", "history": [4.4253, 4.4338, 4.4325], "days": 30 }
                """);
            JsonNode.DeepEquals(JsonNode.Parse(value), expected).Should().BeTrue(value);
        }

        [Fact]
        public async Task Currencies_AreAskedForTogether_OnceAnHour()
        {
            _demand.Subscribe("phone", [EurPln, UsdPln]);
            await _currencies.RefreshAsync(Ct);
            _source.Requests.Should().Be(1);

            _time.Advance(CurrencyProvider.Interval - TimeSpan.FromSeconds(1));
            await _currencies.RefreshAsync(Ct);
            _source.Requests.Should().Be(1);

            _time.Advance(TimeSpan.FromSeconds(1));
            await _currencies.RefreshAsync(Ct);
            _source.Requests.Should().Be(2);
            _store.Get(UsdPln)!.Value.Should().NotBeNull();
        }

        [Fact]
        public async Task Coins_AreAskedForInOneRequestForEachCurrency()
        {
            _demand.Subscribe("phone", [BtcPln, EthPln, BtcUsd]);

            await _coins.RefreshAsync(Ct);

            _source.Requests.Should().Be(2);
        }

        [Fact]
        public async Task ACoinAddedLater_BringsTheOthersAlong_SoTheyStayInOneRequest()
        {
            _demand.Subscribe("phone", [BtcPln]);
            await _coins.RefreshAsync(Ct);
            _time.Advance(TimeSpan.FromMinutes(2));
            _demand.Subscribe("phone", [EthPln]);
            await _coins.RefreshAsync(Ct);
            _source.Requests.Should().Be(2);

            _time.Advance(CoinProvider.Interval - TimeSpan.FromMinutes(1));
            await _coins.RefreshAsync(Ct);
            _source.Requests.Should().Be(2, "both were fetched 4 minutes ago");

            _time.Advance(TimeSpan.FromMinutes(1));
            await _coins.RefreshAsync(Ct);
            _source.Requests.Should().Be(3);
        }

        [Fact]
        public async Task EachProvider_TakesOnlyItsOwnKeys()
        {
            _demand.Subscribe("phone", [EurPln, BtcPln, "weather.n50-06_e19-94.report"]);

            await _currencies.RefreshAsync(Ct);
            _store.Keys.Select(k => k.Key).Should().Equal(EurPln);

            await _coins.RefreshAsync(Ct);
            _store.Keys.Select(k => k.Key).Should().BeEquivalentTo(EurPln, BtcPln);
        }

        [Fact]
        public async Task ACoinTheServiceDoesNotKnow_HasNoValue_AndTheOthersDo()
        {
            const string Unknown = "crypto.no-such-coin_pln.rate";
            _demand.Subscribe("phone", [BtcPln, Unknown]);

            await _coins.RefreshAsync(Ct);

            _store.Get(BtcPln)!.Value.Should().NotBeNull();
            _store.Get(BtcPln)!.Stale.Should().BeFalse();
            _store.Get(Unknown)!.Value.Should().BeNull();
        }

        [Fact]
        public async Task WithoutTheInternet_TheLastRatesStayStale_FridaysOverTheWeekendToo()
        {
            _source.Fixed = _ => Report(4.4);
            _demand.Subscribe("phone", [EurPln, BtcPln]);
            await _currencies.RefreshAsync(Ct);
            await _coins.RefreshAsync(Ct);
            _source.Fixed = _ => throw new RatesException("No internet.");

            _time.Advance(TimeSpan.FromHours(4));
            await _currencies.RefreshAsync(Ct);
            await _coins.RefreshAsync(Ct);

            _store.Get(EurPln)!.Stale.Should().BeTrue();
            _store.Get(EurPln)!.Value!["rate"]!.GetValue<double>().Should().Be(4.4);
            _store.Get(BtcPln)!.Value.Should().BeNull("a price from hours ago says nothing about now");
        }
    }
}
