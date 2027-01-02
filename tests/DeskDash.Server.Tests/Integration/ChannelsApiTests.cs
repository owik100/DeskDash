using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Channels and the YouTube key through the whole server, on the fake platform: nothing is asked on the internet.</summary>
    public sealed class ChannelsApiTests : IAsyncDisposable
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

        private static async Task<JsonNode> Json(HttpResponseMessage response) => JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;

        [Fact]
        public async Task AChannelAdded_IsListed_HasItsNumbers_AndCanBeRemoved()
        {
            using var admin = Admin();
            var response = await admin.PostAsJsonAsync("/api/admin/channels", new { url = "youtube.com/@example" }, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var channel = await Json(response);
            (channel["name"]!.GetValue<string>(), channel["service"]!.GetValue<string>()).Should().Be(("example", "youtube"));
            JsonNode.DeepEquals(JsonNode.Parse(await admin.GetStringAsync("/api/admin/channels", Ct)), new JsonArray(channel.DeepClone())).Should().BeTrue();

            var key = channel["key"]!.GetValue<string>();
            var values = await _server.WaitForDataAsync(key, v => v[key]?["v"] is not null);
            values[key]!["v"]!["followers"]!.GetValue<long>().Should().BeGreaterThan(0);
            _server.Services.GetRequiredService<FakeChannelSource>().Requests.Should().Be(1);

            var id = channel["id"]!.GetValue<string>();
            (await admin.DeleteAsync($"/api/admin/channels/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await admin.DeleteAsync($"/api/admin/channels/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("@nothing")]
        public async Task WhatIsNoChannel_IsRefusedInWords(string? url)
        {
            using var admin = Admin();
            var response = await admin.PostAsJsonAsync("/api/admin/channels", new { url }, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("@name");
        }

        [Fact]
        public async Task TheKey_IsSavedEncryptedOnceItWorks_AndNeverGivenBack()
        {
            using var admin = Admin();
            Task<HttpResponseMessage> Save(string? key) => admin.PutAsJsonAsync("/api/admin/youtube", new { key }, Ct);
            Task<string> Saved() => admin.GetStringAsync("/api/admin/youtube", Ct);
            var file = Path.Combine(_server.DataDirectory, "youtube.json");

            (await Saved()).Should().Be("""{"hasKey":false}""");
            (await Save(null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Save("two words")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            var refused = await Save("wrong-key");
            refused.StatusCode.Should().Be(HttpStatusCode.BadGateway);
            (await Json(refused))["error"]!.GetValue<string>().Should().Contain("not valid").And.NotContain("wrong-key");
            File.Exists(file).Should().BeFalse();

            (await (await Save(" good-key ")).Content.ReadAsStringAsync(Ct)).Should().Be("""{"hasKey":true}""");
            (await File.ReadAllTextAsync(file, Ct)).Should().NotContain("good-key");
            (await Save("wrong-key")).StatusCode.Should().Be(HttpStatusCode.BadGateway);
            (await Saved()).Should().Be("""{"hasKey":true}""", "a key that is refused leaves the saved one");

            (await Save("")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await Saved()).Should().Be("""{"hasKey":false}""");
        }

        [Fact]
        public async Task APairedDevice_GetsNeither()
        {
            using var device = _server.CreateDeviceClient();
            (await device.GetAsync("/api/admin/channels", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await device.PutAsJsonAsync("/api/admin/youtube", new { key = "x" }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
    }
}
