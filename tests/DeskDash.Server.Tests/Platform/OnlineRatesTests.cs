using System.Net;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>The answers of Frankfurter and CoinGecko, as they gave them on 2026-12-24, shortened; nothing here goes to the internet.</summary>
    public class OnlineRatesTests
    {
        private const string Frankfurter = """
            {"amount":1.0,"base":"EUR","start_date":"2026-12-21","end_date":"2026-12-23","rates":{
              "2026-12-23":{"IDR":19674.91,"JPY":172.73,"PLN":4.4325,"USD":1.0678},
              "2026-12-21":{"IDR":19679.73,"JPY":173.05,"PLN":4.4253},
              "2026-12-22":{"IDR":19702.15,"JPY":172.84,"PLN":4.4338,"USD":1.069}}}
            """;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private static RatePair Pair(string key) => RatePair.TryParse(key, out var pair) ? pair : throw new ArgumentException(key);

        private static (FrankfurterRates Rates, AnsweringHandler Handler) Rates(string body, HttpStatusCode status = HttpStatusCode.OK)
        {
            var handler = new AnsweringHandler(_ => (status, body));
            return (new FrankfurterRates(new At(), handler), handler);
        }

        private static (CoinGeckoPrices Prices, AnsweringHandler Handler, At Time) Prices(Func<Uri, (HttpStatusCode, string)> answer)
        {
            var handler = new AnsweringHandler(answer);
            var time = new At();
            return (new CoinGeckoPrices(time, handler), handler, time);
        }

        /// <summary>A week of hourly prices in dollars, 48011 to 48178, ending at 48180.</summary>
        private static string Coin(string id, string price, string change = "2.5") =>
            $$"""{"id":"{{id}}","symbol":"btc","name":"Bitcoin","current_price":{{price}},"price_change_percentage_24h":9.9,"price_change_percentage_7d_in_currency":6.03934,"sparkline_in_7d":{"price":[{{string.Join(',', Enumerable.Range(0, 167).Select(i => 48011 + i))}},48180]},"price_change_percentage_24h_in_currency":{{change}}}""";

        [Fact]
        public async Task Currencies_AreAskedAgainstTheEuro_AndPairsWorkedOut()
        {
            var (rates, handler) = Rates(Frankfurter);
            var pairs = new[] { "currency.eur_pln.rate", "currency.usd_pln.rate", "currency.pln_eur.rate", "currency.idr_eur.rate" }.Select(Pair).ToList();

            var found = await rates.GetAsync(pairs, Ct);

            handler.Asked.Single().RequestUri!.AbsoluteUri.Should().Be("https://api.frankfurter.dev/v1/2025-12-24..?base=EUR&symbols=IDR,PLN,USD");
            var euro = found[pairs[0]];
            (euro.Symbol, euro.Name, euro.Rate, euro.ChangePercent, euro.Date, euro.HistoryDays).Should().Be(("EUR", "Euro", 4.4325, -0.029, new DateOnly(2026, 12, 23), 365));
            euro.History.Should().Equal(4.4253, 4.4338, 4.4325);

            found[pairs[1]].Rate.Should().BeApproximately(4.4325 / 1.0678, 1e-6);
            found[pairs[1]].History.Should().HaveCount(2, "the dollar has no rate on the first day");
            found[pairs[2]].Rate.Should().BeApproximately(1 / 4.4325, 1e-7);
            found[pairs[3]].Rate.Should().BeApproximately(1 / 19674.91, 1e-10, "a tiny rate keeps its digits");
        }

        [Fact]
        public async Task ACurrencyWithoutRates_IsLeftOut_AndOneDayHasNoChange()
        {
            var (rates, _) = Rates("""{"base":"EUR","rates":{"2026-12-23":{"PLN":4.4325}}}""");

            var found = await rates.GetAsync([Pair("currency.eur_pln.rate"), Pair("currency.eur_try.rate")], Ct);

            found.Should().ContainSingle();
            found.Values.Single().ChangePercent.Should().BeNull();
        }

        [Fact]
        public async Task ACoin_HasThePriceInItsCurrency_AndItsWeekScaledToIt()
        {
            var (prices, handler, _) = Prices(_ => (HttpStatusCode.OK, $"[{Coin("bitcoin", "200431", "2.19505")}]"));
            var pair = Pair("crypto.bitcoin_pln.rate");

            var report = (await prices.GetAsync([pair, Pair("crypto.no-such-coin_pln.rate")], Ct)).Should().ContainSingle().Which.Value;

            (report.Symbol, report.Name, report.Rate, report.ChangePercent, report.Date, report.HistoryDays).Should().Be(("BTC", "Bitcoin", 200431, 2.195, null, 7));
            report.WeekChangePercent.Should().Be(6.039, "in złoty, not from the week in dollars");
            report.History.Should().HaveCount(168);
            report.History[^1].Should().Be(200431, "the week comes in dollars and must end at the price in złoty");
            report.History[0].Should().BeApproximately(48011 / 48180.0 * 200431, 1);

            var asked = handler.Asked.Single();
            asked.RequestUri!.Host.Should().Be("api.coingecko.com");
            asked.RequestUri.Query.Should().StartWith("?vs_currency=pln&ids=bitcoin%2Cno-such-coin&sparkline=true&price_change_percentage=24h,7d");
            asked.Headers.UserAgent.ToString().Should().NotBeEmpty("it answers 403 without one").And.NotContain("DeskDash");
        }

        [Theory]
        [InlineData("""{"id":"bitcoin","symbol":"btc","name":"Bitcoin","current_price":5,"price_change_percentage_24h":null,"sparkline_in_7d":null}""")]
        [InlineData("""{"id":"bitcoin","symbol":"btc","name":"Bitcoin","current_price":5,"sparkline_in_7d":{"price":[]}}""")]
        public async Task ACoinWithoutAWeekOrAChange_StillHasItsPrice(string coin)
        {
            var (prices, _, _) = Prices(_ => (HttpStatusCode.OK, $"[{coin}]"));

            var report = (await prices.GetAsync([Pair("crypto.bitcoin_pln.rate")], Ct)).Values.Single();

            (report.Rate, report.ChangePercent, report.WeekChangePercent).Should().Be((5, null, null));
            report.History.Should().BeEmpty();
        }

        [Fact]
        public async Task TheYearOfACoin_IsAskedForAlone_InItsCurrency()
        {
            var (prices, handler, _) = Prices(_ => (HttpStatusCode.OK, """{"prices":[[1766620800000,313367.22486859246],[1766707200000,null],[1798118180000,201738.9674171307]],"market_caps":[],"total_volumes":[]}"""));

            (await prices.YearAsync(Pair("crypto.bitcoin_pln.rate"), Ct)).Should().Equal(313367, 201739);

            handler.Asked.Single().RequestUri!.AbsoluteUri.Should().Be("https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=pln&days=365&interval=daily");
        }

        [Fact]
        public async Task TheYearOfAnUnknownCoin_IsARatesException()
        {
            var (prices, _, _) = Prices(_ => (HttpStatusCode.NotFound, """{"error":"coin not found"}"""));
            var get = () => prices.YearAsync(Pair("crypto.no-such-coin_pln.rate"), Ct);
            await get.Should().ThrowAsync<RatesException>().WithMessage("CoinGecko answered with an error (404: coin not found).");
        }

        [Fact]
        public async Task ACoinWithoutAPrice_IsLeftOut()
        {
            var (prices, _, _) = Prices(_ => (HttpStatusCode.OK, """[{"id":"bitcoin","symbol":"btc","name":"Bitcoin","current_price":null}]"""));
            (await prices.GetAsync([Pair("crypto.bitcoin_pln.rate")], Ct)).Should().BeEmpty();
        }

        [Fact]
        public async Task TheListOfCoins_IsFetchedOnceADay_WithoutIdsThatFitNoKey()
        {
            var (prices, handler, time) = Prices(_ => (HttpStatusCode.OK, """[{"id":"bitcoin","symbol":"btc","name":"Bitcoin"},{"id":"Odd_One","symbol":"o","name":"Odd"}]"""));

            (await prices.CoinsAsync(Ct)).Should().Equal(new Coin("bitcoin", "BTC", "Bitcoin"));
            await prices.CoinsAsync(Ct);
            handler.Asked.Should().ContainSingle();

            time.Now += CoinGeckoPrices.CoinsFor;
            await prices.CoinsAsync(Ct);
            handler.Asked.Should().HaveCount(2);
        }

        [Fact]
        public async Task AListThatDidNotCome_IsAskedForAgain()
        {
            var fails = true;
            var (prices, _, _) = Prices(_ => fails ? (HttpStatusCode.TooManyRequests, "{}") : (HttpStatusCode.OK, """[{"id":"bitcoin","symbol":"btc","name":"Bitcoin"}]"""));
            var ask = () => prices.CoinsAsync(Ct);
            await ask.Should().ThrowAsync<RatesException>().WithMessage("CoinGecko got too many requests*");

            fails = false;
            (await prices.CoinsAsync(Ct)).Should().ContainSingle();
        }

        [Theory]
        [InlineData(HttpStatusCode.BadRequest, """{"error":"invalid vs_currency"}""", "CoinGecko answered with an error (400: invalid vs_currency).")]
        [InlineData(HttpStatusCode.OK, "<html>Sign in to the Wi-Fi</html>", "*not what DeskDash expects*")]
        [InlineData(HttpStatusCode.OK, "{}", "*not what DeskDash expects*")]
        public async Task ABadAnswerAboutCoins_IsARatesException(HttpStatusCode status, string body, string message)
        {
            var (prices, _, _) = Prices(_ => (status, body));
            var get = () => prices.GetAsync([Pair("crypto.bitcoin_pln.rate")], Ct);
            await get.Should().ThrowAsync<RatesException>().WithMessage(message);
        }

        [Theory]
        [InlineData(HttpStatusCode.NotFound, """{"message":"not found"}""", "Frankfurter answered with an error (404: not found).")]
        [InlineData(HttpStatusCode.OK, "{}", "*not what DeskDash expects*")]
        [InlineData(HttpStatusCode.OK, """{"rates":{"yesterday":{"PLN":4}}}""", "*not what DeskDash expects*")]
        public async Task ABadAnswerAboutCurrencies_IsARatesException(HttpStatusCode status, string body, string message)
        {
            var get = () => Rates(body, status).Rates.GetAsync([Pair("currency.eur_pln.rate")], Ct);
            await get.Should().ThrowAsync<RatesException>().WithMessage(message);
        }

        private sealed class At : TimeProvider
        {
            public DateTimeOffset Now { get; set; } = new(2026, 12, 24, 13, 0, 0, TimeSpan.Zero);

            public override DateTimeOffset GetUtcNow() => Now;
        }
    }
}
