using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Feeds through the whole server, on the fake platform: nothing is asked on the internet.</summary>
    public sealed class FeedsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        private static Task<HttpResponseMessage> Add(HttpClient admin, string? url) => admin.PostAsJsonAsync("/api/admin/feeds", new { url }, Ct);

        [Fact]
        public async Task AFeedAdded_IsListed_AndItsItemsComeUnderItsKey()
        {
            using var admin = Admin();

            var response = await Add(admin, " example.com/feed ");
            var feed = JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (feed["name"]!.GetValue<string>(), feed["url"]!.GetValue<string>()).Should().Be(("News of example.com", "https://example.com/feed"));
            JsonNode.DeepEquals(JsonNode.Parse(await admin.GetStringAsync("/api/admin/feeds", Ct)), new JsonArray(feed.DeepClone())).Should().BeTrue();
            File.Exists(Path.Combine(_server.DataDirectory, "feeds.json")).Should().BeTrue();

            var key = feed["key"]!.GetValue<string>();
            var values = await _server.WaitForDataAsync(key, v => v[key]?["v"] is not null);
            values[key]!["v"]!["items"]!.AsArray().Should().HaveCount(20);
            _server.Services.GetRequiredService<FakeFeedSource>().Requests.Should().Be(1);
            JsonNode.Parse(await _server.CreateDeviceClient().GetStringAsync("/api/catalog", Ct))!["keys"]!.ToJsonString().Should().NotContain("\"feed.");
        }

        [Fact]
        public async Task ADevice_OpensAnArticleOnThePc_ButNoOtherPage()
        {
            using var admin = Admin();
            var key = JsonNode.Parse(await (await Add(admin, "https://example.com/feed")).Content.ReadAsStringAsync(Ct))!["key"]!.GetValue<string>();
            var link = (await _server.WaitForDataAsync(key, v => v[key]?["v"] is not null))[key]!["v"]!["items"]![0]!["link"]!.GetValue<string>();
            using var device = _server.CreateDeviceClient();

            var opened = await device.PostAsJsonAsync("/api/actions/feed.open", new { value = link }, Ct);
            var refused = await device.PostAsJsonAsync("/api/actions/feed.open", new { value = "https://evil.example/" }, Ct);

            opened.StatusCode.Should().Be(HttpStatusCode.OK);
            refused.IsSuccessStatusCode.Should().BeFalse();
            _server.Services.GetRequiredService<FakeLinkOpener>().Opened.Should().Equal(new Uri(link));
        }

        [Fact]
        public async Task AFeedRemoved_IsGone()
        {
            using var admin = Admin();
            var id = JsonNode.Parse(await (await Add(admin, "https://example.com/feed")).Content.ReadAsStringAsync(Ct))!["id"]!.GetValue<string>();

            (await admin.DeleteAsync($"/api/admin/feeds/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await admin.DeleteAsync($"/api/admin/feeds/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.GetStringAsync("/api/admin/feeds", Ct)).Should().Be("[]");
        }

        [Theory]
        [InlineData(null, HttpStatusCode.BadRequest)]
        [InlineData("", HttpStatusCode.BadRequest)]
        [InlineData("news", HttpStatusCode.BadRequest)]
        [InlineData("two words.com", HttpStatusCode.BadRequest)]
        [InlineData("file:///c:/feed.xml", HttpStatusCode.BadRequest)]
        [InlineData("ftp://example.com/feed", HttpStatusCode.BadRequest)]
        [InlineData("example.com/nothing", HttpStatusCode.BadGateway)]
        [InlineData("feed://example.com/rss", HttpStatusCode.OK)]
        [InlineData("http://192.168.1.10:8080/rss", HttpStatusCode.OK)]
        public async Task OnlyTheAddressOfAFeed_IsTaken(string? url, HttpStatusCode status)
        {
            using var admin = Admin();
            var response = await Add(admin, url);
            response.StatusCode.Should().Be(status);
            if (status != HttpStatusCode.OK)
            {
                JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!["error"]!.GetValue<string>().Should().NotBeEmpty();
                (await admin.GetStringAsync("/api/admin/feeds", Ct)).Should().Be("[]");
            }
        }

        [Fact]
        public async Task APairedDevice_DoesNotGetTheAddresses()
        {
            var response = await _server.CreateDeviceClient().GetAsync("/api/admin/feeds", Ct);
            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
    }
}
