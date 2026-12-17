using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Core.Providers;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>media.now on the fake player, and its covers at /api/media/art/{id}. A new server per test.</summary>
    public sealed class MediaApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private async Task<JsonObject> NowAsync() =>
            (await _server.WaitForDataAsync("media.now", v => v["media.now"]?["v"]?["art"] is not null))["media.now"]!["v"]!.AsObject();

        [Fact]
        public async Task Catalog_MediaNowIsOnDemand()
        {
            using var client = _server.CreateDeviceClient();
            var catalog = JsonNode.Parse(await client.GetStringAsync("/api/catalog", TestContext.Current.CancellationToken))!;

            var key = catalog["keys"]!.AsArray().Single(k => k!["key"]!.GetValue<string>() == "media.now")!;
            key["cost"]!.GetValue<string>().Should().Be("onDemand");
            key["state"]!.GetValue<string>().Should().Be("available");
        }

        [Fact]
        public async Task WithoutDemand_NothingIsRead()
        {
            // The server has run a moment: an always-on source would have a value by now.
            await Task.Delay(700, TestContext.Current.CancellationToken);

            _server.Store.Get("media.now")!.Timestamp.Should().BeNull();
        }

        [Fact]
        public async Task Art_ServedByTheIdInMediaNow_WithoutAToken_CachedForGood()
        {
            var now = await NowAsync();
            now["title"]!.GetValue<string>().Should().Be("Paper Lanterns");
            var id = now["art"]!.GetValue<string>();

            using var anonymous = _server.CreateClient();
            var response = await anonymous.GetAsync($"/api/media/art/{id}", TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            response.Content.Headers.ContentType!.MediaType.Should().Be("image/png");
            response.Headers.CacheControl!.ToString().Should().Contain("immutable");
            var bytes = await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken);
            bytes.Should().Equal(_server.Services.GetRequiredService<MediaArtCache>().Get(id)!.Bytes);
        }

        [Theory]
        [InlineData("0123456789abcdef0123456789abcdef")]
        [InlineData("not-an-id")]
        [InlineData("0123456789ABCDEF0123456789ABCDEF")]
        public async Task Art_UnknownOrMalformedId_NotFound(string id)
        {
            using var anonymous = _server.CreateClient();

            var response = await anonymous.GetAsync($"/api/media/art/{id}", TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Fact]
        public async Task Next_ThroughTheApi_ChangesTheTrackAndItsCover()
        {
            var first = await NowAsync();
            using var client = _server.CreateDeviceClient();

            var response = await client.PostAsync("/api/actions/media.next", null, TestContext.Current.CancellationToken);
            response.StatusCode.Should().Be(HttpStatusCode.OK);

            var second = (await _server.WaitForDataAsync("media.now", v => v["media.now"]?["v"]?["title"]?.GetValue<string>() == "Glass Orchard"))["media.now"]!["v"]!;
            second["art"]!.GetValue<string>().Should().NotBe(first["art"]!.GetValue<string>());
        }

        [Fact]
        public async Task Seek_ThroughTheApi_MovesInTheTrack()
        {
            (await NowAsync())["canSeek"]!.GetValue<bool>().Should().BeTrue();
            using var client = _server.CreateDeviceClient();
            using var body = new StringContent("""{ "value": 120 }""", System.Text.Encoding.UTF8, "application/json");

            var response = await client.PostAsync("/api/actions/media.seek", body, TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            await _server.WaitForDataAsync("media.now", v => v["media.now"]?["v"]?["position"]?.GetValue<int>() >= 120);
        }

        [Fact]
        public async Task SetSource_ThenSetVolume_ThroughTheApi_ShowTheChosenAppWithItsVolume()
        {
            (await NowAsync())["volume"]!.GetValue<int>().Should().Be(80);
            using var client = _server.CreateDeviceClient();

            using (var source = new StringContent("""{ "value": "MSEdge" }""", System.Text.Encoding.UTF8, "application/json"))
            {
                (await client.PostAsync("/api/actions/media.setSource", source, TestContext.Current.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
            }

            using (var volume = new StringContent("""{ "value": 30 }""", System.Text.Encoding.UTF8, "application/json"))
            {
                (await client.PostAsync("/api/actions/media.setVolume", volume, TestContext.Current.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
            }

            var now = (await _server.WaitForDataAsync("media.now", v => v["media.now"]?["v"]?["volume"]?.GetValue<int>() == 30))["media.now"]!["v"]!;
            now["source"]!["id"]!.GetValue<string>().Should().Be("MSEdge");
            now["auto"]!.GetValue<bool>().Should().BeFalse();
        }
    }
}
