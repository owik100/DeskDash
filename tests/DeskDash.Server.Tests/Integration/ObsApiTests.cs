using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>OBS through the whole server, on the fake platform.</summary>
    public sealed class ObsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private FakeObsController Obs => _server.Services.GetRequiredService<FakeObsController>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        private static async Task<JsonNode> Json(HttpResponseMessage response) => JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;

        [Fact]
        public async Task ADevice_ReadsAndControlsObs()
        {
            using var phone = _server.CreateDeviceClient();
            var values = await _server.WaitForDataAsync("obs.now", v => v["obs.now"]?["v"]?["state"]?.GetValue<string>() == "ready");
            var now = values["obs.now"]!["v"]!;
            now["record"]!["active"]!.GetValue<bool>().Should().BeTrue();
            now["stream"]!["active"]!.GetValue<bool>().Should().BeFalse();
            now["scenes"]!.AsArray().Should().HaveCount(4);

            (await phone.PostAsJsonAsync("/api/actions/obs.setStream", new { value = true }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await phone.PostAsJsonAsync("/api/actions/obs.setRecord", new { value = false }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await phone.PostAsJsonAsync("/api/actions/obs.setScene", new { value = "Camera" }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);

            await _server.WaitForDataAsync("obs.now", v => v["obs.now"]!["v"] is { } o
                && o["stream"]!["active"]!.GetValue<bool>() && !o["record"]!["active"]!.GetValue<bool>() && o["scene"]!.GetValue<string>() == "Camera");
        }

        [Fact]
        public async Task ADevice_PausesTheRecording_AndMutesTheMicrophone()
        {
            using var phone = _server.CreateDeviceClient();
            (await phone.PostAsJsonAsync("/api/actions/obs.setPause", new { value = true }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await phone.PostAsJsonAsync("/api/actions/obs.setMute", new { value = new { name = "Mic/Aux", muted = true } }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            await _server.WaitForDataAsync("obs.now", v => v["obs.now"]?["v"]?["record"]?["paused"]?.GetValue<bool>() == true
                && v["obs.now"]!["v"]!["sounds"]![0]!.ToJsonString() == """{"name":"Mic/Aux","muted":true,"mic":true}""");

            foreach (var wrong in new object[] { new { name = "Mic/Aux" }, new { muted = true }, new { name = 1, muted = true } })
            {
                (await phone.PostAsJsonAsync("/api/actions/obs.setMute", new { value = wrong }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            }
        }

        [Theory]
        [InlineData(ObsProblem.NotRunning, "off")]
        [InlineData(ObsProblem.WrongPassword, "setup")]
        public async Task WithoutObs_TheDataSaysWhy(ObsProblem problem, string state)
        {
            Obs.Problem = problem;
            var values = await _server.WaitForDataAsync("obs.now", v => v["obs.now"]?["v"]?["state"]?.GetValue<string>() == state);
            values["obs.now"]!["v"]!["message"]!.GetValue<string>().Should().NotBeEmpty();
        }

        [Fact]
        public async Task ObsThatDoesNotRun_ComesWithTheAppThatStartsIt_WhenItIsOnTheList()
        {
            using var admin = Admin();
            Obs.Problem = ObsProblem.NotRunning;
            var before = await _server.WaitForDataAsync("obs.now", v => v["obs.now"]?["v"]?["state"]?.GetValue<string>() == "off");
            before["obs.now"]!["v"]!["app"].Should().BeNull();

            await admin.PostAsJsonAsync("/api/admin/apps", new { target = "https://obsproject.com/", name = "OBS page" }, Ct);
            var added = await Json(await admin.PostAsJsonAsync("/api/admin/apps", new { target = FakeAppLauncher.Obs }, Ct));
            await _server.WaitForDataAsync("obs.now", v => v["obs.now"]!["v"]!["app"]?.GetValue<string>() == added["id"]!.GetValue<string>());
        }

        [Fact]
        public async Task ADeviceNotAllowed_ControlsNothing()
        {
            using var phone = _server.CreateDeviceClient();
            var devices = _server.Services.GetRequiredService<DeviceRegistry>();
            devices.Update(devices.All().Single().Id, "phone", null, strongActions: false);

            foreach (var (action, value) in new (string, object)[] { ("obs.setStream", true), ("obs.setRecord", false), ("obs.setScene", "Camera"), ("obs.setPause", true), ("obs.setMute", new { name = "Mic/Aux", muted = true }) })
            {
                (await phone.PostAsJsonAsync($"/api/actions/{action}", new { value }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            }

            var status = await Obs.GetStatusAsync(Ct);
            status.Stream.Active.Should().BeFalse();
            status.Record.Active.Should().BeTrue();
            status.Scene.Should().Be("Game");
            status.Record.Halted.Should().BeFalse();
            status.Sounds[0].Muted.Should().BeFalse();
        }

        [Fact]
        public async Task ThePanel_SavesThePassword_AndNeverGetsItBack()
        {
            using var admin = Admin();
            var first = await Json(await admin.GetAsync("/api/admin/obs", Ct));
            first["port"]!.GetValue<int>().Should().Be(4455);
            first["hasPassword"]!.GetValue<bool>().Should().BeFalse();
            first["state"]!.GetValue<string>().Should().Be("ready");

            Obs.Problem = ObsProblem.WrongPassword;
            var saved = await admin.PutAsJsonAsync("/api/admin/obs", new { port = 4460, password = "secret word" }, Ct);
            var text = await saved.Content.ReadAsStringAsync(Ct);
            text.Should().NotContain("secret word");
            var answer = JsonNode.Parse(text)!;
            answer["port"]!.GetValue<int>().Should().Be(4460);
            answer["hasPassword"]!.GetValue<bool>().Should().BeTrue();
            answer["state"]!.GetValue<string>().Should().Be("setup");
            answer["message"]!.GetValue<string>().Should().Contain("password");
            (await File.ReadAllTextAsync(Path.Combine(_server.DataDirectory, "obs.json"), Ct)).Should().NotContain("secret word");

            (await admin.PutAsJsonAsync("/api/admin/obs", new { port = 0 }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(await admin.PutAsJsonAsync("/api/admin/obs", new { port = 4455 }, Ct)))["hasPassword"]!.GetValue<bool>().Should().BeTrue("left out, it stays");
        }

        [Fact]
        public async Task OnlyThePanel_SeesTheSettings()
        {
            using var phone = _server.CreateDeviceClient();
            (await phone.GetAsync("/api/admin/obs", Ct)).StatusCode.Should().NotBe(HttpStatusCode.OK);
        }
    }
}
