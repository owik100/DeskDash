using System.Net;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    public class DashboardsApiTests : IClassFixture<FakeServerFactory>
    {
        private readonly FakeServerFactory _server;
        private readonly HttpClient _client;

        public DashboardsApiTests(FakeServerFactory server)
        {
            _server = server;
            _client = server.CreateDeviceClient();
        }

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        [Fact]
        public async Task List_HasTheShippedDashboard()
        {
            var list = JsonNode.Parse(await _client.GetStringAsync("/api/dashboards", Ct))!.AsArray();

            list.Select(d => d!.ToJsonString()).Should().Contain(
                """{"id":"pc-monitoring","name":"PC Monitoring","profile":"phone-portrait","pages":2}""");
        }

        [Fact]
        public async Task ById_ReturnsPagesAndWidgets_LeavingOutEmptyFields()
        {
            var dashboard = JsonNode.Parse(await _client.GetStringAsync("/api/dashboards/pc-monitoring", Ct))!;

            dashboard["columns"]!.GetValue<int>().Should().Be(4);
            dashboard["rows"]!.GetValue<int>().Should().Be(8);
            var pages = dashboard["pages"]!.AsArray();
            pages.Select(p => (string?)p!["id"]).Should().Equal("pc", "audio");

            var cpu = pages[0]!["widgets"]![0]!;
            cpu.ToJsonString().Should().Be(
                """{"id":"cpu-usage","kind":"gauge","title":"CPU","bind":{"value":"cpu.usage"},"position":{"row":0,"column":0,"rowSpan":2,"columnSpan":2},"config":{"warning":80,"critical":95}}""");

            var mute = pages[1]!["widgets"]![1]!.AsObject();
            mute["bind"]!["set"]!.GetValue<string>().Should().Be("audio.setMute");
            var output = pages[1]!["widgets"]![2]!.AsObject();
            output.ContainsKey("config").Should().BeFalse("empty fields are left out");
        }

        [Fact]
        public async Task ShippedDashboard_UsesOnlyKeysAndActionsTheServerHas()
        {
            var catalog = JsonNode.Parse(await _client.GetStringAsync("/api/catalog", Ct))!;
            var keys = catalog["keys"]!.AsArray().Select(k => (string)k!["key"]!).ToHashSet();
            var actions = catalog["actions"]!.AsArray().Select(a => (string)a!["id"]!).ToHashSet();
            var dashboard = JsonNode.Parse(await _client.GetStringAsync("/api/dashboards/pc-monitoring", Ct))!;

            var targets = dashboard["pages"]!.AsArray()
                .SelectMany(p => p!["widgets"]!.AsArray())
                .SelectMany(w => w!["bind"]!.AsObject().Select(b => (string)b.Value!))
                .ToList();

            targets.Should().NotBeEmpty();
            targets.Where(t => !keys.Contains(t) && !actions.Contains(t)).Should().BeEmpty(
                "every bind of the shipped dashboard must exist on the fake platform (one GPU)");
        }

        [Fact]
        public async Task UnknownId_Is404WithAnError()
        {
            var response = await _client.GetAsync("/api/dashboards/nope", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await response.Content.ReadAsStringAsync(Ct)).Should().Be("""{"error":"No dashboard with id 'nope'."}""");
        }

        [Fact]
        public async Task FolderFromSettings_SkipsBrokenFiles_AndSeesChangesWithoutRestart()
        {
            var path = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(path);
            try
            {
                File.WriteAllText(Path.Combine(path, "good.json"), """{ "id": "good", "name": "Good", "pages": [ { "id": "p", "name": "P" } ] }""");
                File.WriteAllText(Path.Combine(path, "bad.json"), """{ "id": "bad", "name": "Bad", "pages": [ { "id": "p" } ] }""");
                await using var server = _server.WithWebHostBuilder(b => b.UseSetting("Dashboards:Path", path));
                using var client = server.CreateDeviceClient();

                (await IdsAsync(client)).Should().Equal("good");

                File.WriteAllText(Path.Combine(path, "new.json"), """{ "id": "new", "name": "New", "pages": [ { "id": "p", "name": "P" } ] }""");

                (await IdsAsync(client)).Should().Equal("good", "new");
            }
            finally
            {
                Directory.Delete(path, recursive: true);
            }
        }

        private static async Task<List<string>> IdsAsync(HttpClient client) =>
            JsonNode.Parse(await client.GetStringAsync("/api/dashboards", Ct))!.AsArray().Select(d => (string)d!["id"]!).ToList();
    }
}
