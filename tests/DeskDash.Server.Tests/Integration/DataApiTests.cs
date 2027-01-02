using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Core.Platform;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    public class DataApiTests : IClassFixture<FakeServerFactory>
    {
        private readonly FakeServerFactory _server;
        private readonly HttpClient _client;

        public DataApiTests(FakeServerFactory server)
        {
            _server = server;
            _client = server.CreateDeviceClient();
            _server.Metrics.Fixed = null;
            _server.Metrics.Failure = null;
            _server.Audio.SetDefaultOutputDevice("fake-speakers");
            _server.Audio.SetVolume(40);
            _server.Audio.SetMute(false);
        }

        // ---------- catalog ----------

        [Fact]
        public async Task Catalog_ListsKeysWithTypeUnitAndState()
        {
            var catalog = await GetJsonAsync("/api/catalog");

            catalog["platform"]!.GetValue<string>().Should().Be("fake");
            var keys = catalog["keys"]!.AsArray().ToDictionary(k => k!["key"]!.GetValue<string>(), k => k!.AsObject());
            keys.Keys.Should().Contain(["cpu.usage", "cpu.temp", "ram.usage", "gpu.0.usage", "gpu.1.temp", "audio.volume", "audio.devices"]);

            var cpu = keys["cpu.usage"];
            cpu["type"]!.GetValue<string>().Should().Be("number");
            cpu["unit"]!.GetValue<string>().Should().Be("%");
            cpu["precision"]!.GetValue<int>().Should().Be(0);
            cpu["cost"]!.GetValue<string>().Should().Be("cheap");
            cpu["state"]!.GetValue<string>().Should().Be("available");
            cpu.ContainsKey("reason").Should().BeFalse();
            cpu.ContainsKey("maxKey").Should().BeFalse();
            keys["ram.used"]["maxKey"]!.GetValue<string>().Should().Be("ram.total");
            keys["ram.total"]["constant"]!.GetValue<bool>().Should().BeTrue();
            cpu.ContainsKey("constant").Should().BeFalse();
            keys["audio.volume"]["setBy"]!.GetValue<string>().Should().Be("audio.setVolume");
            cpu.ContainsKey("setBy").Should().BeFalse();
            keys["audio.device"]["choicesKey"]!.GetValue<string>().Should().Be("audio.devices");
            cpu.ContainsKey("choicesKey").Should().BeFalse();
            cpu.ContainsKey("steps").Should().BeFalse();

            keys["audio.devices"]["type"]!.GetValue<string>().Should().Be("list");
        }

        [Fact]
        public async Task Catalog_ListsActionsWithTheirValue()
        {
            var catalog = await GetJsonAsync("/api/catalog");

            var actions = catalog["actions"]!.AsArray().ToDictionary(a => a!["id"]!.GetValue<string>(), a => a!.AsObject());
            actions.Keys.Should().Equal(
                "apps.open", "audio.setDefaultDevice", "audio.setMute", "audio.setVolume", "audio.toggleMute",
                "feed.open",
                "media.next", "media.playPause", "media.prev", "media.seek", "media.setSource", "media.setVolume",
                "mic.setDefaultDevice", "mic.setMute", "mic.setVolume", "mic.toggleMute", "obs.setMute", "obs.setPause", "obs.setRecord", "obs.setScene", "obs.setStream",
                "shortcuts.press");

            var setVolume = actions["audio.setVolume"];
            setVolume["value"]!.ToJsonString().Should().Be("""{"type":"number","min":0,"max":100}""");
            setVolume["state"]!.GetValue<string>().Should().Be("available");
            setVolume["description"]!.GetValue<string>().Should().NotBeEmpty();
            setVolume.ContainsKey("confirm").Should().BeFalse();
            setVolume.ContainsKey("reason").Should().BeFalse();

            actions["audio.setDefaultDevice"]["value"]!["type"]!.GetValue<string>().Should().Be("string");
            actions["audio.toggleMute"].ContainsKey("value").Should().BeFalse();
        }

        // ---------- data ----------

        [Fact]
        public async Task Data_HasValuesShortlyAfterStart()
        {
            var values = await _server.WaitForDataAsync("cpu.usage,audio.*", v => v["cpu.usage"]?["v"] is not null && v["audio.device"]?["v"]?["id"]?.GetValue<string>() == "fake-speakers");

            values.Select(kv => kv.Key).Should().BeEquivalentTo(
                ["cpu.usage", "audio.volume", "audio.muted", "audio.device", "audio.devices"]);
            values["audio.device"]!["v"]!["id"]!.GetValue<string>().Should().Be("fake-speakers");
            values["audio.devices"]!["v"]!.AsArray().Should().HaveCount(3);
        }

        [Fact]
        public async Task Data_ValueShape_LeavesOutEmptyStatusAndStale()
        {
            var values = await _server.WaitForDataAsync("audio.muted", v => v["audio.muted"]?["v"] is not null);

            var muted = values["audio.muted"]!.AsObject();
            muted.Select(kv => kv.Key).Should().Equal("v");
        }

        [Fact]
        public async Task Data_ReflectsChangesMadeOnThePc()
        {
            _server.Audio.SetVolume(70);
            _server.Audio.SetDefaultOutputDevice("fake-headphones");

            var values = await _server.WaitForDataAsync("audio.*",
                v => v["audio.volume"]?["v"]?.GetValue<double>() == 70 &&
                     v["audio.device"]?["v"]?["id"]?.GetValue<string>() == "fake-headphones");

            values["audio.volume"]!["v"]!.GetValue<double>().Should().Be(70);
        }

        [Fact]
        public async Task Data_WidgetStatusesFollowTheLevelsOfTheDefaultDashboard()
        {
            // pc-monitoring: the CPU gauge warns at 80 and is critical at 95; the GPU temperature at 80 and 90.
            _server.Metrics.Fixed = new SystemMetrics(97, 50, 50, 1, 2, [new GpuMetrics(0, "GPU", 10, 40)]);

            var values = await _server.WaitForDataAsync("cpu.usage,gpu.0.temp",
                v => v["cpu.usage"]?["w"]?["pc-monitoring/cpu-usage"]?.GetValue<string>() == "critical");

            values["cpu.usage"]!["w"]!.ToJsonString().Should().Be("""{"pc-monitoring/cpu-usage":"critical"}""");
            values["cpu.usage"]!.AsObject().ContainsKey("s").Should().BeFalse("\"s\" was replaced by \"w\"");
            values["gpu.0.temp"]!.AsObject().ContainsKey("w").Should().BeFalse("a normal widget is left out");
        }

        [Fact]
        public async Task Data_LevelsOfDashboardsInTheFolderAtStartup_AreApplied()
        {
            await using var server = new FakeServerFactory();
            var folder = Path.Combine(server.DataDirectory, "dashboards");
            Directory.CreateDirectory(folder);
            File.WriteAllText(Path.Combine(folder, "mine.json"), """
                { "id": "mine", "name": "Mine", "pages": [ { "id": "p", "name": "P", "widgets": [
                  { "id": "ram", "kind": "gauge", "bind": { "value": "ram.usage" }, "config": { "warning": 0 } } ] } ] }
                """);
            server.Metrics.Fixed = new SystemMetrics(10, 50, 50, 1, 2, [new GpuMetrics(0, "GPU", 10, 40)]);

            var values = await server.WaitForDataAsync("ram.usage", v => v["ram.usage"]?["v"] is not null);

            values["ram.usage"]!["w"]!.ToJsonString().Should().Be("""{"mine/ram":"warning"}""",
                "the levels are there from the first value on, without waiting for a change of the folder");
        }

        [Fact]
        public async Task Data_BrokenSource_MarksKeysStale_AndRecovers()
        {
            _server.Metrics.Fixed = new SystemMetrics(33, 50, 50, 1, 2, [new GpuMetrics(0, "GPU", 10, 40)]);
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["v"]?.GetValue<double>() == 33);

            _server.Metrics.Failure = new InvalidOperationException("sensor gone");
            var stale = await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["stale"] is not null);
            stale["cpu.usage"]!["v"]!.GetValue<double>().Should().Be(33, "the last value is kept");

            _server.Metrics.Failure = null;
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["stale"] is null);
        }

        [Fact]
        public async Task Data_ListsPatternsThatMatchNothing()
        {
            var json = await GetJsonAsync("/api/data?keys=cpu.usage,weather.*,nope.key");

            json["unknown"]!.AsArray().Select(n => n!.GetValue<string>()).Should().Equal("weather.*", "nope.key");
            json["ts"]!.GetValue<long>().Should().BeGreaterThan(1_700_000_000);
        }

        [Fact]
        public async Task Data_AcceptsRepeatedKeysParameter()
        {
            var json = await GetJsonAsync("/api/data?keys=cpu.usage&keys=ram.usage");

            json["values"]!.AsObject().Select(kv => kv.Key).Should().BeEquivalentTo(["cpu.usage", "ram.usage"]);
        }

        [Theory]
        [InlineData("/api/data")]
        [InlineData("/api/data?keys=")]
        [InlineData("/api/data?keys=CPU.Usage")]
        [InlineData("/api/data?keys=audio*")]
        public async Task Data_MissingOrInvalidKeys_Returns400(string url)
        {
            var response = await _client.GetAsync(url, TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        [Fact]
        public async Task Data_BadRequest_SaysWhatIsWrong()
        {
            var response = await _client.GetAsync("/api/data?keys=cpu.usage,CPU.Usage", TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken))
                .Should().Be("""{"error":"Invalid keys: CPU.Usage"}""");
        }

        [Theory]
        [InlineData("/system/status")]
        [InlineData("/audio/volume")]
        [InlineData("/hubs/system/negotiate?negotiateVersion=1")]
        public async Task OldEndpoints_AreGone(string url)
        {
            var response = url.Contains("negotiate")
                ? await _client.PostAsync(url, null, TestContext.Current.CancellationToken)
                : await _client.GetAsync(url, TestContext.Current.CancellationToken);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        private async Task<JsonObject> GetJsonAsync(string url)
        {
            var response = await _client.GetAsync(url);
            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
        }
    }
}
