using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using DeskDash.Core.Platform;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    public class ActionsApiTests : IClassFixture<FakeServerFactory>
    {
        private readonly FakeServerFactory _server;
        private readonly HttpClient _client;

        public ActionsApiTests(FakeServerFactory server)
        {
            _server = server;
            _client = server.CreateDeviceClient();
            _server.Capabilities.Set(PlatformFeature.AudioVolume, CapabilityStatus.Available);
            _server.Audio.SetDefaultOutputDevice("fake-speakers");
            _server.Audio.SetVolume(40);
            _server.Audio.SetMute(false);
        }

        [Fact]
        public async Task SetVolume_ChangesTheVolume_AndDataFollows()
        {
            var (status, json) = await PostAsync("/api/actions/audio.setVolume", """{ "value": 30 }""");

            status.Should().Be(HttpStatusCode.OK);
            json.ToJsonString().Should().Be("""{"ok":true}""");
            _server.Audio.GetVolume()!.Level.Should().Be(30);
            await _server.WaitForDataAsync("audio.volume", v => v["audio.volume"]?["v"]?.GetValue<double>() == 30);
        }

        [Fact]
        public async Task ToggleMute_WorksWithEmptyBodyAndNoContentType()
        {
            var response = await _client.PostAsync("/api/actions/audio.toggleMute", null, TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            _server.Audio.GetVolume()!.IsMuted.Should().BeTrue();
        }

        [Theory]
        [InlineData("application/x-www-form-urlencoded")] // curl -d, PowerShell Invoke-WebRequest -Body
        [InlineData("text/plain")]
        public async Task JsonBody_IsReadWhateverTheContentType(string contentType)
        {
            var content = new StringContent("""{ "value": 25 }""", Encoding.UTF8, contentType);

            var response = await _client.PostAsync("/api/actions/audio.setVolume", content, TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
            _server.Audio.GetVolume()!.Level.Should().Be(25);
        }

        [Fact]
        public async Task SetDefaultDevice_SwitchesTheOutput()
        {
            var (status, _) = await PostAsync("/api/actions/audio.setDefaultDevice", """{ "value": "fake-headphones" }""");

            status.Should().Be(HttpStatusCode.OK);
            await _server.WaitForDataAsync("audio.device", v => v["audio.device"]?["v"]?["id"]?.GetValue<string>() == "fake-headphones");
        }

        [Fact]
        public async Task Microphone_MuteAndSwitch_ShowInItsData()
        {
            (await PostAsync("/api/actions/mic.setMute", """{ "value": true }""")).Item1.Should().Be(HttpStatusCode.OK);
            _server.Microphone.GetVolume()!.IsMuted.Should().BeTrue();
            await _server.WaitForDataAsync("mic.muted", v => v["mic.muted"]?["v"]?.GetValue<bool>() == true);

            (await PostAsync("/api/actions/mic.setDefaultDevice", """{ "value": "fake-headset" }""")).Item1.Should().Be(HttpStatusCode.OK);
            await _server.WaitForDataAsync("mic.device", v => v["mic.device"]?["v"]?["id"]?.GetValue<string>() == "fake-headset");
        }

        [Fact]
        public async Task UnknownAction_Returns404()
        {
            var (status, json) = await PostAsync("/api/actions/audio.nope", "{}");

            status.Should().Be(HttpStatusCode.NotFound);
            json["ok"]!.GetValue<bool>().Should().BeFalse();
            json["code"]!.GetValue<string>().Should().Be("unknownAction");
            json["error"]!.GetValue<string>().Should().ContainEquivalentOf("unknown action");
        }

        [Theory]
        [InlineData("""{ "value": 150 }""")]
        [InlineData("""{ "value": "loud" }""")]
        [InlineData("{}")]
        [InlineData("")]
        [InlineData("not json")]
        public async Task BadValue_Returns400_AndChangesNothing(string body)
        {
            var (status, json) = await PostAsync("/api/actions/audio.setVolume", body);

            status.Should().Be(HttpStatusCode.BadRequest);
            json["code"]!.GetValue<string>().Should().Be("invalidArguments");
            _server.Audio.GetVolume()!.Level.Should().Be(40);
        }

        [Fact]
        public async Task UnknownDevice_Returns422()
        {
            var (status, json) = await PostAsync("/api/actions/audio.setDefaultDevice", """{ "value": "nope" }""");

            status.Should().Be(HttpStatusCode.UnprocessableEntity);
            json["code"]!.GetValue<string>().Should().Be("failed");
            json["error"]!.GetValue<string>().Should().Be("Audio device not found: nope");
        }

        [Fact]
        public async Task UnavailableFeature_Returns409_AndCatalogShowsIt()
        {
            _server.Capabilities.Set(PlatformFeature.AudioVolume, CapabilityStatus.Unsupported("No audio here"));

            var (status, json) = await PostAsync("/api/actions/audio.setMute", """{ "value": true }""");

            status.Should().Be(HttpStatusCode.Conflict);
            json["code"]!.GetValue<string>().Should().Be("unavailable");
            _server.Audio.GetVolume()!.IsMuted.Should().BeFalse();

            var catalog = JsonNode.Parse(await _client.GetStringAsync("/api/catalog", TestContext.Current.CancellationToken))!;
            var setMute = catalog["actions"]!.AsArray().Single(a => a!["id"]!.GetValue<string>() == "audio.setMute")!;
            setMute["state"]!.GetValue<string>().Should().Be("unsupported");
            setMute["reason"]!.GetValue<string>().Should().Be("No audio here");
        }

        [Fact]
        public async Task GetIsNotAllowed()
        {
            var response = await _client.GetAsync("/api/actions/audio.toggleMute", TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.MethodNotAllowed);
            _server.Audio.GetVolume()!.IsMuted.Should().BeFalse();
        }

        private async Task<(HttpStatusCode Status, JsonObject Json)> PostAsync(string url, string body)
        {
            var response = await _client.PostAsync(url, new StringContent(body, Encoding.UTF8, "application/json"), TestContext.Current.CancellationToken);
            var text = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
            return (response.StatusCode, JsonNode.Parse(text)!.AsObject());
        }
    }
}
