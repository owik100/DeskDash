using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Core.Platform;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Exchange rates and crypto prices through the whole server, on the fake platform: nothing is asked on the internet.</summary>
    public sealed class RatesApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        [Theory]
        [InlineData("currency.eur_pln.rate", "EUR")]
        [InlineData("crypto.bitcoin_pln.rate", "BTC")]
        public async Task ARateAskedFor_Comes_AndIsNotInTheCatalog(string key, string symbol)
        {
            var values = await _server.WaitForDataAsync(key, v => v[key]?["v"] is not null);

            var rate = values[key]!["v"]!;
            rate["base"]!.GetValue<string>().Should().Be(symbol);
            rate["quote"]!.GetValue<string>().Should().Be("PLN");
            rate["rate"]!.GetValue<double>().Should().BePositive();
            rate["history"]!.AsArray().Should().NotBeEmpty();
            (await _server.CreateDeviceClient().GetStringAsync("/api/catalog", Ct)).Should().NotContain("_pln.rate");
        }

        [Fact]
        public async Task TheYearOfACoin_ComesUnderItsOwnKey()
        {
            const string Year = "crypto.bitcoin_pln.year";
            var values = await _server.WaitForDataAsync(Year, v => v[Year]?["v"] is not null);
            values[Year]!["v"]!["history"]!.AsArray().Should().HaveCount(366);
        }

        [Fact]
        public async Task ThePanel_GetsWhatThereIsToChoose()
        {
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(_server);

            var currencies = JsonNode.Parse(await admin.GetStringAsync("/api/admin/rates/currencies", Ct))!.AsArray();
            var coins = JsonNode.Parse(await admin.GetStringAsync("/api/admin/rates/coins", Ct))!.AsArray();

            JsonNode.DeepEquals(currencies.Single(c => c!["code"]!.GetValue<string>() == "PLN"),
                JsonNode.Parse("""{ "code": "PLN", "name": "Polish złoty", "forCoins": true }""")).Should().BeTrue();
            JsonNode.DeepEquals(coins[0], JsonNode.Parse("""{ "id": "bitcoin", "symbol": "BTC", "name": "Bitcoin" }""")).Should().BeTrue();
        }

        [Fact]
        public async Task WithoutTheInternet_TheListOfCoinsSaysSo()
        {
            await using var offline = _server.WithWebHostBuilder(b => Microsoft.AspNetCore.TestHost.WebHostBuilderExtensions.ConfigureTestServices(b,
                s => s.AddSingleton<ICoinSource, Offline>()));
            using var admin = offline.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(offline);

            var response = await admin.GetAsync("/api/admin/rates/coins", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadGateway);
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!["error"]!.GetValue<string>().Should().Be("No internet.");
        }

        [Theory]
        [InlineData("currencies")]
        [InlineData("coins")]
        public async Task TheLists_AreForThePanelOnly(string list)
        {
            using var phone = _server.CreateDeviceClient();
            (await phone.GetAsync("/api/admin/rates/" + list, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        private sealed class Offline : ICoinSource
        {
            public Task<IReadOnlyDictionary<RatePair, RateReport>> GetAsync(IReadOnlyCollection<RatePair> pairs, CancellationToken cancellationToken) => throw new RatesException("No internet.");

            public Task<IReadOnlyList<double>> YearAsync(RatePair pair, CancellationToken cancellationToken) => throw new RatesException("No internet.");

            public Task<IReadOnlyList<Coin>> CoinsAsync(CancellationToken cancellationToken) => throw new RatesException("No internet.");
        }
    }
}
