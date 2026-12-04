using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using DeskDash.Server.Api.Admin;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>/api/admin on the fake platform, a new server (and data folder) per test.</summary>
    public sealed class AdminApiTests : IAsyncLifetime
    {
        private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

        private readonly FakeServerFactory _server = new();
        private HttpClient _admin = null!;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private string SettingsFile => Path.Combine(_server.DataDirectory, "settings.json");

        private string DashboardsFolder => Path.Combine(_server.DataDirectory, "dashboards");

        public ValueTask InitializeAsync()
        {
            _admin = _server.CreateClient();
            _admin.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            return ValueTask.CompletedTask;
        }

        public async ValueTask DisposeAsync()
        {
            _admin.Dispose();
            await _server.DisposeAsync();
        }

        // Guard

        [Fact]
        public async Task WithoutTheHeader_IsRefused()
        {
            using var client = _server.CreateClient();

            var response = await client.GetAsync("/api/admin/status", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain(AdminGuard.HeaderName);
        }

        [Fact]
        public async Task FromAnotherComputer_IsRefused_AndChangesNothing()
        {
            using var request = new HttpRequestMessage(HttpMethod.Put, "/api/admin/dashboards/x") { Content = DashboardBody("x", "X") };
            request.Headers.Add(FakeServerFactory.RemoteAddressHeader, "192.168.0.50");

            var response = await _admin.SendAsync(request, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("only on the computer running the server");
            File.Exists(Path.Combine(DashboardsFolder, "x.json")).Should().BeFalse();
        }

        [Fact]
        public async Task WithAnotherHostName_IsRefused()
        {
            // What a page using DNS rebinding sends: its own host name, resolved to this computer.
            var response = await _admin.GetAsync("http://deskdash.example.com/api/admin/status", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("host name localhost");
        }

        [Theory]
        [InlineData("127.0.0.1", "localhost:5267")]
        [InlineData("::1", "[::1]:5267")]
        [InlineData("::ffff:127.0.0.1", "127.0.0.1")]
        [InlineData("127.0.0.1", "LOCALHOST")]
        public void Guard_LetsThroughThisComputer(string address, string host)
        {
            var context = Context(address, host, withHeader: true);

            AdminGuard.Refusal(context).Should().BeNull();
        }

        [Theory]
        [InlineData(null, "localhost", true)]
        [InlineData("192.168.0.50", "localhost", true)]
        [InlineData("127.0.0.1", "192.168.0.102:5267", true)]
        [InlineData("127.0.0.1", "localhost", false)]
        public void Guard_RefusesTheRest(string? address, string host, bool withHeader)
        {
            AdminGuard.Refusal(Context(address, host, withHeader)).Should().NotBeNull();
        }

        // Status

        [Fact]
        public async Task Status_DescribesTheServer_AndListsConnectedDevices()
        {
            await using var hub = await ConnectHubAsync("test-phone");

            var status = await Json(await _admin.GetAsync("/api/admin/status", Ct));

            status["version"]!.GetValue<string>().Should().NotBeNullOrWhiteSpace();
            status["platform"]!.GetValue<string>().Should().Be("fake");
            status["dataFolder"]!.GetValue<string>().Should().Be(_server.DataDirectory);
            status["uptimeSeconds"]!.GetValue<long>().Should().BeGreaterThanOrEqualTo(0);
            var device = status["devices"]!.AsArray().Should().ContainSingle().Subject!;
            device["device"]!.GetValue<string>().Should().Be("test-phone");
            device["address"]!.GetValue<string>().Should().Be("127.0.0.1");
            status["features"]!.AsArray().Select(f => (string)f!["feature"]!).Should().Contain(["cpuUsage", "cpuTemperature", "audioVolume"]);
            status["dashboards"]!.ToJsonString().Should().Be("""{"count":1,"problems":[]}""");
        }

        [Fact]
        public async Task Status_DoesNotListTheAdminPanel()
        {
            await using var panel = await ConnectHubAsync("Admin panel", kind: "admin");
            await using var phone = await ConnectHubAsync("test-phone");

            var devices = (await Json(await _admin.GetAsync("/api/admin/status", Ct)))["devices"]!.AsArray();

            devices.Select(d => (string)d!["device"]!).Should().Equal("test-phone");
        }

        [Fact]
        public async Task Status_ForgetsADeviceThatDisconnected()
        {
            var hub = await ConnectHubAsync("test-phone");
            await hub.DisposeAsync();

            var deadline = DateTime.UtcNow + Wait;
            JsonArray devices;
            do
            {
                devices = (await Json(await _admin.GetAsync("/api/admin/status", Ct)))["devices"]!.AsArray();
            }
            while (devices.Count > 0 && DateTime.UtcNow < deadline && await Delay());

            devices.Should().BeEmpty();
        }

        // Settings

        [Fact]
        public async Task Settings_Get_ShowsTheSettingsInUse()
        {
            var settings = await Json(await _admin.GetAsync("/api/admin/settings", Ct));

            settings["settings"]!["server"]!["port"]!.GetValue<int>().Should().Be(5267);
            settings["settings"]!["thresholds"]!["cpu.usage"]!.ToJsonString().Should().Be("""{"warning":80,"critical":95,"blink":true}""");
            settings["settings"]!["demand"]!["httpLeaseSeconds"]!.GetValue<double>().Should().Be(30);
            settings["running"]!["port"]!.GetValue<int>().Should().Be(5267);
            settings["restartRequired"]!.GetValue<bool>().Should().BeFalse();
            settings["file"]!.GetValue<string>().Should().Be(SettingsFile);
            settings["fileError"].Should().BeNull();
            settings["problems"]!.AsArray().Should().BeEmpty();
        }

        [Fact]
        public async Task Settings_Put_KeepsOtherFields_AndAppliesThresholdsAtOnce()
        {
            File.WriteAllText(SettingsFile, """{ "MyNote": "keep me", "Server": { "Port": 5267 } }""");

            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "server": { "port": 6000 }, "thresholds": { "cpu.usage": { "warning": 10, "critical": 20 } } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var settings = await Json(response);
            settings["restartRequired"]!.GetValue<bool>().Should().Be(settings["running"]!["addressOverride"] is null);
            settings["settings"]!["thresholds"]!.ToJsonString().Should().Be("""{"cpu.usage":{"warning":10,"critical":20,"blink":true}}""");

            var file = JsonNode.Parse(File.ReadAllText(SettingsFile))!;
            file["MyNote"]!.GetValue<string>().Should().Be("keep me");
            file["Server"]!.ToJsonString().Should().Be("""{"Port":6000}""");
            // The defaults of appsettings.json that were left out are written as "off", so they stay removed.
            file["Thresholds"]!.AsObject().Where(t => t.Value is JsonValue).Select(t => t.Key)
                .Should().BeEquivalentTo(["cpu.temp", "ram.usage", "gpu.0.usage", "gpu.0.temp"]);

            _server.Store.Thresholds.Should().ContainSingle().Which.Value.Should().Be(new DeskDash.Core.Data.Threshold(10, 20));
        }

        [Fact]
        public async Task Settings_PutInvalid_ListsEveryProblem_AndWritesNothing()
        {
            var response = await _admin.PutAsync("/api/admin/settings",
                JsonBody("""{ "Server": { "Port": 70000, "Prot": 1 }, "Thresholds": { "cpu.usage": { "Warning": 95, "Critical": 80 } } }"""), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            var problems = (await Json(response))["problems"]!.AsArray().Select(p => (string)p!).ToList();
            problems.Should().HaveCount(3);
            problems.Should().Contain(p => p.Contains("Server.Port")).And.Contain(p => p.Contains("Server.Prot")).And.Contain(p => p.Contains("Warning (95)"));
            File.Exists(SettingsFile).Should().BeFalse();
        }

        [Theory]
        [InlineData("""{ "Server": """, "not valid JSON")]
        [InlineData("[1, 2]", "JSON object")]
        public async Task Settings_PutNotAnObject_IsRefused(string body, string error)
        {
            var response = await _admin.PutAsync("/api/admin/settings", JsonBody(body), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain(error);
        }

        [Fact]
        public async Task Settings_HandEdits_AreAppliedWhileRunning_AndABrokenFileKeepsTheCurrentOnes()
        {
            File.WriteAllText(SettingsFile, """{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2 } } }""");
            await WaitUntil(() => _server.Store.Thresholds.TryGetValue("cpu.usage", out var t) && t.Warning == 1);

            File.WriteAllText(SettingsFile, """{ "Thresholds": { "cpu.usage": { "Warning": 50""");
            JsonNode settings;
            var deadline = DateTime.UtcNow + Wait;
            do
            {
                settings = await Json(await _admin.GetAsync("/api/admin/settings", Ct));
            }
            while (settings["fileError"] is null && DateTime.UtcNow < deadline && await Delay());

            settings["fileError"]!.GetValue<string>().Should().Contain("not valid JSON");
            _server.Store.Thresholds["cpu.usage"].Warning.Should().Be(1, "a half-written file changes nothing");

            var put = await _admin.PutAsync("/api/admin/settings", JsonBody("""{ "server": { "port": 6000 } }"""), Ct);
            put.StatusCode.Should().Be(HttpStatusCode.Conflict, "a file being edited by hand is never overwritten");
            (await Json(put))["error"]!.GetValue<string>().Should().Contain("Fix or delete");
        }

        // Dashboards

        [Fact]
        public async Task Dashboards_ListFilesAndProblems()
        {
            File.WriteAllText(Path.Combine(EnsureDashboards(), "broken.json"), """{ "id": "broken", "name": "Broken", "pages": [] }""");

            var list = await Json(await _admin.GetAsync("/api/admin/dashboards", Ct));

            list["dashboards"]!.ToJsonString().Should().Be(
                """[{"id":"pc-monitoring","name":"PC Monitoring","profile":"phone-portrait","pages":2,"file":"pc-monitoring.json"}]""");
            var problem = list["problems"]!.AsArray().Should().ContainSingle().Subject!;
            problem["file"]!.GetValue<string>().Should().Be("broken.json");
            problem["errors"]![0]!.GetValue<string>().Should().Contain("at least one page");
        }

        [Fact]
        public async Task Dashboard_Put_CreatesThenReplaces()
        {
            var created = await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("desk", "Desk"), Ct);
            var replaced = await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("desk", "Desk, renamed"), Ct);

            created.StatusCode.Should().Be(HttpStatusCode.Created);
            created.Headers.Location!.ToString().Should().Be("/api/dashboards/desk");
            (await created.Content.ReadAsStringAsync(Ct)).Should().Be("""{"id":"desk","file":"desk.json","created":true}""");
            replaced.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(replaced))["created"]!.GetValue<bool>().Should().BeFalse();

            var dashboard = await Json(await _admin.GetAsync("/api/dashboards/desk", Ct));
            dashboard["name"]!.GetValue<string>().Should().Be("Desk, renamed");
        }

        [Fact]
        public async Task Dashboard_PutInvalid_ListsProblems_AndWritesNothing()
        {
            var response = await _admin.PutAsync("/api/admin/dashboards/desk",
                JsonBody("""{ "id": "desk", "name": "Desk", "colums": 2, "pages": [] }"""), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["problems"]!.AsArray().Should().ContainSingle().Which!.GetValue<string>().Should().Contain("colums");
            File.Exists(Path.Combine(DashboardsFolder, "desk.json")).Should().BeFalse();
        }

        [Fact]
        public async Task Dashboard_PutWithAnotherIdInTheBody_IsRefused()
        {
            var response = await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("other", "Other"), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["problems"]![0]!.GetValue<string>().Should().Contain("does not match 'desk'");
        }

        [Fact]
        public async Task Dashboard_Delete_RemovesIt()
        {
            var first = await _admin.DeleteAsync("/api/admin/dashboards/pc-monitoring", Ct);
            var second = await _admin.DeleteAsync("/api/admin/dashboards/pc-monitoring", Ct);

            first.StatusCode.Should().Be(HttpStatusCode.NoContent);
            second.StatusCode.Should().Be(HttpStatusCode.NotFound);
            File.Exists(Path.Combine(DashboardsFolder, "pc-monitoring.json")).Should().BeFalse();
        }

        [Fact]
        public async Task Settings_PutThresholdLook_ReachesTheCatalog_AndTellsConnectedClients()
        {
            var changed = Channel.CreateUnbounded<bool>();
            await using var hub = await ConnectHubAsync("test-phone");
            hub.On("CatalogChanged", () => changed.Writer.TryWrite(true));

            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "thresholds": { "cpu.usage": { "warning": 70, "critical": 90, "criticalColor": "rose", "blink": false } } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            await ReadWithin(changed);
            var catalog = await Json(await _admin.GetAsync("/api/catalog", Ct));
            var keys = catalog["keys"]!.AsArray();
            keys.Single(k => (string)k!["key"]! == "cpu.usage")!["threshold"]!.ToJsonString().Should().Be(
                """{"warning":70,"critical":90,"criticalColor":"rose","blink":false}""");
            keys.Single(k => (string)k!["key"]! == "ram.usage")!.AsObject().ContainsKey("threshold").Should().BeFalse(
                "thresholds the body left out are removed");
        }

        // DashboardsChanged

        [Fact]
        public async Task SavingADashboard_TellsConnectedClients()
        {
            var changed = Channel.CreateUnbounded<bool>();
            await using var hub = await ConnectHubAsync("test-phone", changed);

            await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("desk", "Desk"), Ct);

            await ReadWithin(changed);
        }

        [Fact]
        public async Task EditingAFileByHand_TellsConnectedClients()
        {
            var changed = Channel.CreateUnbounded<bool>();
            await using var hub = await ConnectHubAsync("test-phone", changed);
            await _admin.GetAsync("/api/dashboards", Ct); // the first read, which is not a change

            File.WriteAllText(Path.Combine(EnsureDashboards(), "hand.json"), """{ "id": "hand", "name": "Hand", "pages": [ { "id": "p", "name": "P" } ] }""");

            await ReadWithin(changed);
        }

        // Helpers

        private async Task<HubConnection> ConnectHubAsync(string device, Channel<bool>? changed = null, string? kind = null)
        {
            var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                })
                .Build();
            if (changed is not null)
            {
                hub.On("DashboardsChanged", () => changed.Writer.TryWrite(true));
            }

            await hub.StartAsync(Ct);
            await hub.InvokeAsync<JsonNode>("Hello", new { protocol = 1, device, kind }, Ct);
            return hub;
        }

        private static async Task ReadWithin(Channel<bool> channel)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            timeout.CancelAfter(Wait);
            await channel.Reader.ReadAsync(timeout.Token);
        }

        private string EnsureDashboards()
        {
            _server.Services.GetType(); // starts the server, which copies the default dashboards
            Directory.CreateDirectory(DashboardsFolder);
            return DashboardsFolder;
        }

        private static async Task WaitUntil(Func<bool> condition)
        {
            var deadline = DateTime.UtcNow + Wait;
            while (!condition() && DateTime.UtcNow < deadline && await Delay())
            {
            }

            condition().Should().BeTrue("the condition should hold within {0}", Wait);
        }

        private static async Task<bool> Delay()
        {
            await Task.Delay(50, Ct);
            return true;
        }

        private static DefaultHttpContext Context(string? address, string host, bool withHeader)
        {
            var context = new DefaultHttpContext();
            context.Connection.RemoteIpAddress = address is null ? null : IPAddress.Parse(address);
            context.Request.Host = HostString.FromUriComponent(host);
            if (withHeader)
            {
                context.Request.Headers[AdminGuard.HeaderName] = "1";
            }

            return context;
        }

        private static StringContent JsonBody(string json) => new(json, Encoding.UTF8, "application/json");

        private static StringContent DashboardBody(string id, string name) =>
            JsonBody($$"""{ "id": "{{id}}", "name": "{{name}}", "pages": [ { "id": "p", "name": "P", "widgets": [ { "id": "w", "kind": "value", "bind": { "value": "cpu.usage" } } ] } ] }""");

        private static async Task<JsonNode> Json(HttpResponseMessage response) =>
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;
    }
}
