using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Tests.Usb;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Usb;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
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
            _admin.DefaultRequestHeaders.AddAdmin(_server);
            return ValueTask.CompletedTask;
        }

        public async ValueTask DisposeAsync()
        {
            _admin.Dispose();
            await _server.DisposeAsync();
        }

        // Guard

        [Fact]
        public async Task OverHttps_IsRefused_EvenFromThisComputer()
        {
            // The HTTPS port is the phones', also a phone on a USB cable (adb reverse: loopback, Host localhost).
            using var https = _server.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
            https.DefaultRequestHeaders.AddAdmin(_server);

            var response = await https.GetAsync("/api/admin/status", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["code"]!.GetValue<string>().Should().Be("notLocal");
            (await https.GetAsync("/admin/", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        // Encryption

        [Fact]
        public async Task Status_HasTheCertificatesFingerprint_AndCheckCode()
        {
            var certificate = _server.Services.GetRequiredService<DeskDash.Server.Hosting.ServerCertificate>();

            var encryption = (await Json(await _admin.GetAsync("/api/admin/status", Ct)))["encryption"]!;

            encryption["fingerprint"]!.GetValue<string>().Should().Be(certificate.Fingerprint).And.MatchRegex("^[0-9a-f]{64}$");
            encryption["checkCode"]!.GetValue<string>().Should().Be(certificate.CheckCode).And.MatchRegex("^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$");
            encryption["securePort"]!.GetValue<int>().Should().Be(5268);
            encryption["devHttp"]!.GetValue<bool>().Should().BeFalse("only in development");
        }

        [Fact]
        public async Task ANewCertificate_UnpairsEveryDevice()
        {
            var old = _server.Services.GetRequiredService<DeskDash.Server.Hosting.ServerCertificate>().Fingerprint;
            using var phone = _server.CreateDeviceClient("Pixel 7");
            _server.PairDevice("Tablet");
            (await phone.GetAsync("/api/devices/me", Ct)).StatusCode.Should().Be(HttpStatusCode.OK);

            var response = await _admin.PostAsync("/api/admin/certificate", null, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var encryption = await Json(response);
            encryption["fingerprint"]!.GetValue<string>().Should().NotBe(old);
            _server.Services.GetRequiredService<DeviceRegistry>().All().Should().BeEmpty("each pinned the old certificate");
            (await phone.GetAsync("/api/devices/me", Ct)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Fact]
        public async Task Settings_HaveBothPorts_AndAChangedSecurePortNeedsARestart()
        {
            var before = await Json(await _admin.GetAsync("/api/admin/settings", Ct));
            before["settings"]!["server"]!["securePort"]!.GetValue<int>().Should().Be(5268);
            before["running"]!["securePort"]!.GetValue<int>().Should().Be(5268);

            var saved = await _admin.PutAsync("/api/admin/settings",
                new StringContent("""{ "server": { "port": 5267, "securePort": 6001 } }""", Encoding.UTF8, "application/json"), Ct);

            saved.StatusCode.Should().Be(HttpStatusCode.OK);
            var after = await Json(saved);
            after["settings"]!["server"]!["securePort"]!.GetValue<int>().Should().Be(6001);
            after["restartRequired"]!.GetValue<bool>().Should().BeTrue();
        }

        [Fact]
        public async Task WithoutTheHeader_IsRefused()
        {
            using var client = _server.CreateClient();

            var response = await client.GetAsync("/api/admin/status", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain(AdminGuard.HeaderName);
        }

        [Fact]
        public async Task WithUsbPhones_WithoutTheAdminKey_IsRefused_AndChangesNothing()
        {
            // What an app on a phone reaching the server through adb reverse can send: this computer's address and
            // host name, and the header, but not the key only the user's browser has.
            await using var server = new FakeServerFactory { UsbAutoForward = true };
            using var noKey = server.CreateClient();
            noKey.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            using var wrongKey = server.CreateClient();
            wrongKey.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            wrongKey.DefaultRequestHeaders.Add("Cookie", $"{AdminKey.CookieName}=guess");

            foreach (var client in new[] { noKey, wrongKey })
            {
                var response = await client.PutAsync("/api/admin/dashboards/x", DashboardBody("x", "X"), Ct);

                response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
                (await Json(response))["code"]!.GetValue<string>().Should().Be("adminKey");
            }

            File.Exists(Path.Combine(server.DataDirectory, "dashboards", "x.json")).Should().BeFalse();
            (await noKey.PostAsync("/api/admin/viewer-token", null, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

            using var withKey = server.CreateClient();
            withKey.DefaultRequestHeaders.AddAdmin(server);
            (await withKey.GetAsync("/api/admin/status", Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task WithoutUsbPhones_TheHeaderIsEnough_AndTheBrowserGetsTheKey()
        {
            // So that turning USB on later does not lock the panel's browser out.
            using var client = _server.CreateClient();
            client.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");

            var response = await client.GetAsync("/api/admin/status", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            response.Headers.GetValues("Set-Cookie").Single().Should().StartWith($"{AdminKey.CookieName}={_server.AdminKey().Value};");
            (await _admin.GetAsync("/api/admin/status", Ct)).Headers.Contains("Set-Cookie").Should().BeFalse("it has the key already");
        }

        [Fact]
        public void TheAdminKey_IsKept_AcrossStarts()
        {
            var key = _server.AdminKey();

            key.Value.Length.Should().BeGreaterThanOrEqualTo(AdminKey.MinLength);
            File.ReadAllText(key.Path).Trim().Should().Be(key.Value);
            new AdminKey(key.Path, () => false, NullLogger<AdminKey>.Instance).Value.Should().Be(key.Value, "the next start reads the same file");
        }

        [Fact]
        public void ABadKeyFile_IsReplaced()
        {
            var file = Path.Combine(_server.DataDirectory, "other", "admin.key");
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file, "short");

            var key = new AdminKey(file, () => false, NullLogger<AdminKey>.Instance);

            key.Value.Length.Should().BeGreaterThanOrEqualTo(AdminKey.MinLength);
            File.ReadAllText(file).Trim().Should().Be(key.Value);
            key.Matches(key.Value).Should().BeTrue();
            key.Matches("short").Should().BeFalse();
            key.Matches(null).Should().BeFalse();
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
            var context = Context(address, host, withHeader: true, withKey: true);

            AdminGuard.Refusal(context, KeyNeeded()).Should().BeNull();
        }

        [Fact]
        public void Guard_WithoutUsbPhones_NeedsNoKey()
        {
            AdminGuard.Refusal(Context("127.0.0.1", "localhost", withHeader: true, withKey: false), _server.AdminKey()).Should().BeNull();
        }

        [Theory]
        [InlineData(null, "localhost", true, true)]
        [InlineData("192.168.0.50", "localhost", true, true)]
        [InlineData("127.0.0.1", "192.168.0.102:5267", true, true)]
        [InlineData("127.0.0.1", "localhost", false, true)]
        [InlineData("127.0.0.1", "localhost", true, false)]
        public void Guard_RefusesTheRest(string? address, string host, bool withHeader, bool withKey)
        {
            AdminGuard.Refusal(Context(address, host, withHeader, withKey), KeyNeeded()).Should().NotBeNull();
        }

        /// <summary>The test server's key, needed as while phones on USB are set up.</summary>
        private AdminKey KeyNeeded() => new(_server.AdminKey().Path, () => true, NullLogger<AdminKey>.Instance);

        // Server

        [Fact]
        public async Task TheServer_SaysItRuns_InRunningJson_AndWritesItsLog()
        {
            // Read gives null while the file can't be read, e.g. while an antivirus scans the file just written.
            var file = Path.Combine(_server.DataDirectory, "running.json");
            DeskDash.Core.Runtime.RunningServer? running = null;
            await WaitUntil(() => (running = DeskDash.Core.Runtime.RunningServer.Read(file)) is not null);

            running!.ProcessId.Should().Be(Environment.ProcessId);
            running.IsAlive().Should().BeTrue();
            await WaitUntil(() => Directory.Exists(Path.Combine(_server.DataDirectory, "logs")) &&
                                  Directory.EnumerateFiles(Path.Combine(_server.DataDirectory, "logs"), "deskdash-*.log").Any());
        }

        [Fact]
        public async Task Logs_GivesTheNewLines_AndWriteToFileCanBeTurnedOff()
        {
            var first = await Json(await _admin.GetAsync("/api/admin/logs", Ct));
            var last = first["last"]!.GetValue<long>();
            first["writeToFile"]!.GetValue<bool>().Should().BeTrue();
            first["folder"]!.GetValue<string>().Should().Be(Path.Combine(_server.DataDirectory, "logs"));

            var off = await _admin.PutAsync("/api/admin/settings", JsonBody("""{ "logs": { "writeToFile": false } }"""), Ct);
            off.StatusCode.Should().Be(HttpStatusCode.OK);

            var next = await Json(await _admin.GetAsync($"/api/admin/logs?after={last}", Ct));
            var entries = next["entries"]!.AsArray();
            entries.Should().Contain(e => e!["message"]!.GetValue<string>().Contains("no longer written"));
            entries.Select(e => e!["id"]!.GetValue<long>()).Should().OnlyContain(id => id > last);
            entries[0]!["level"]!.GetValue<string>().Should().Be("info");
            next["writeToFile"]!.GetValue<bool>().Should().BeFalse();
            _server.Services.GetRequiredService<DeskDash.Server.Logs.LogSwitch>().WriteToFile.Should().BeFalse();
        }

        [Fact]
        public async Task Logs_AreForTheAdminOnly()
        {
            using var phone = _server.CreateDeviceClient();

            (await phone.GetAsync("/api/admin/logs", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task Stop_StopsTheServer_AfterAnswering()
        {
            var lifetime = _server.Services.GetRequiredService<Microsoft.Extensions.Hosting.IHostApplicationLifetime>();

            var response = await _admin.PostAsync("/api/admin/server/stop", null, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Accepted);
            await WaitUntil(() => lifetime.ApplicationStopping.IsCancellationRequested);
        }

        [Fact]
        public async Task Stop_IsAnAdminCall()
        {
            using var phone = _server.CreateDeviceClient();

            (await phone.PostAsync("/api/admin/server/stop", null, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            _server.Services.GetRequiredService<Microsoft.Extensions.Hosting.IHostApplicationLifetime>()
                .ApplicationStopping.IsCancellationRequested.Should().BeFalse();
        }

        // Status

        [Fact]
        public async Task Status_DescribesTheServer_AndListsConnectedDevices()
        {
            await using var hub = await ConnectHubAsync("test-phone", app: "0.1.0");

            var status = await Json(await _admin.GetAsync("/api/admin/status", Ct));

            status["version"]!.GetValue<string>().Should().NotBeNullOrWhiteSpace();
            status["protocol"]!.GetValue<int>().Should().Be(DeskProtocol.Version);
            status["minProtocol"]!.GetValue<int>().Should().Be(DeskProtocol.MinVersion);
            status["platform"]!.GetValue<string>().Should().Be("fake");
            status["dataFolder"]!.GetValue<string>().Should().Be(_server.DataDirectory);
            status["local"]!.AsArray().Should().NotBeNull();
            status["network"]!.AsArray().Should().NotBeNull();
            status["uptimeSeconds"]!.GetValue<long>().Should().BeGreaterThanOrEqualTo(0);
            var device = status["devices"]!.AsArray().Should().ContainSingle().Subject!;
            device["device"]!.GetValue<string>().Should().Be("test-phone");
            device["address"]!.GetValue<string>().Should().Be("127.0.0.1");
            device["app"]!.GetValue<string>().Should().Be("0.1.0");
            device["protocol"]!.GetValue<int>().Should().Be(DeskProtocol.Version);
            status["features"]!.AsArray().Select(f => (string)f!["feature"]!).Should().Contain(["cpuUsage", "cpuTemperature", "audioVolume"]);
            status["dashboards"]!.ToJsonString().Should().Be("""{"count":1,"problems":[]}""");
        }

        [Fact]
        public async Task Devices_ShowTheAppVersionAndProtocol_WhileConnected()
        {
            await using (await ConnectHubAsync("test-phone", app: "  0.2.0 "))
            {
                var connected = (await Json(await _admin.GetAsync("/api/admin/devices", Ct)))["devices"]!.AsArray().Single()!;
                connected["app"]!.GetValue<string>().Should().Be("0.2.0");
                connected["protocol"]!.GetValue<int>().Should().Be(DeskProtocol.Version);
            }

            var deadline = DateTime.UtcNow + Wait;
            JsonObject gone;
            do
            {
                gone = (await Json(await _admin.GetAsync("/api/admin/devices", Ct)))["devices"]!.AsArray().Single()!.AsObject();
            }
            while (gone["connected"]!.GetValue<bool>() && DateTime.UtcNow < deadline && await Delay());

            gone["connected"]!.GetValue<bool>().Should().BeFalse();
            gone.ContainsKey("app").Should().BeFalse();
            gone.ContainsKey("protocol").Should().BeFalse();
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
            settings["settings"]!["demand"]!["httpLeaseSeconds"]!.GetValue<double>().Should().Be(30);
            settings["settings"]!.AsObject().Select(p => p.Key).Should().Equal("server", "libreHardwareMonitor", "demand", "usb", "logs", "network", "browser");
            settings["settings"]!["network"]!.ToJsonString().Should().Be("""{"adapter":"","pingHost":"1.1.1.1"}""");
            settings["settings"]!["browser"]!.ToJsonString().Should().Be("""{"enabled":false}""", "browser access is off by default");
            settings["settings"]!["libreHardwareMonitor"]!["cpuFan"]!.GetValue<string>().Should().Be("", "automatic until one is chosen");
            settings["settings"]!["logs"]!.ToJsonString().Should().Be("""{"writeToFile":true}""");
            settings["settings"]!["usb"]!.ToJsonString().Should().Be("""{"autoForward":false,"adbPath":""}""");
            settings["running"]!["port"]!.GetValue<int>().Should().Be(5267);
            settings["restartRequired"]!.GetValue<bool>().Should().BeFalse();
            settings["file"]!.GetValue<string>().Should().Be(SettingsFile);
            settings["fileError"].Should().BeNull();
            settings["problems"]!.AsArray().Should().BeEmpty();
        }

        [Fact]
        public async Task Settings_Put_KeepsOtherFields_AndAppliesAtOnce()
        {
            File.WriteAllText(SettingsFile, """{ "MyNote": "keep me", "Server": { "Port": 5267 } }""");

            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "server": { "port": 6000 }, "demand": { "httpLeaseSeconds": 12 } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var settings = await Json(response);
            settings["restartRequired"]!.GetValue<bool>().Should().Be(settings["running"]!["addressOverride"] is null);
            settings["settings"]!["demand"]!["httpLeaseSeconds"]!.GetValue<double>().Should().Be(12);

            var file = JsonNode.Parse(File.ReadAllText(SettingsFile))!;
            file["MyNote"]!.GetValue<string>().Should().Be("keep me");
            file["Server"]!.ToJsonString().Should().Be("""{"Port":6000}""");

            _server.Services.GetRequiredService<DemandTracker>().LeaseDuration.Should().Be(TimeSpan.FromSeconds(12));
        }

        [Fact]
        public async Task Settings_NetworkAdapter_IsWritten_AndAppliesAtOnce()
        {
            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "network": { "adapter": "0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a02" } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(response))["settings"]!["network"]!["adapter"]!.GetValue<string>().Should().Be("0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a02");
            JsonNode.Parse(File.ReadAllText(SettingsFile))!["Network"]!.ToJsonString().Should().Be("""{"Adapter":"0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a02"}""");
            _server.Services.GetRequiredService<NetworkProvider>().Adapter.Should().Be("0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a02");
        }

        [Fact]
        public async Task Settings_PingHost_IsWritten_AndAppliesAtOnce()
        {
            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "network": { "pingHost": "192.168.0.1" } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(response))["settings"]!["network"]!["pingHost"]!.GetValue<string>().Should().Be("192.168.0.1");
            JsonNode.Parse(File.ReadAllText(SettingsFile))!["Network"]!.ToJsonString().Should().Be("""{"PingHost":"192.168.0.1"}""");
            _server.Services.GetRequiredService<PingProvider>().Host.Should().Be("192.168.0.1");
        }

        [Fact]
        public async Task Settings_CpuFan_IsWritten_AndKeepsTheAddress()
        {
            File.WriteAllText(SettingsFile, """{ "LibreHardwareMonitor": { "DataUrl": "http://localhost:8085/data.json" } }""");

            var response = await _admin.PutAsync("/api/admin/settings", JsonBody("""
                { "libreHardwareMonitor": { "cpuFan": "/lpc/it8689e/0/fan/0" } }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(response))["settings"]!["libreHardwareMonitor"]!["cpuFan"]!.GetValue<string>().Should().Be("/lpc/it8689e/0/fan/0");
            JsonNode.Parse(File.ReadAllText(SettingsFile))!["LibreHardwareMonitor"]!.ToJsonString()
                .Should().Be("""{"DataUrl":"http://localhost:8085/data.json","CpuFan":"/lpc/it8689e/0/fan/0"}""");
        }

        [Fact]
        public async Task LhmFans_IsAnAdminCall_AndEmptyWithoutTheApp()
        {
            (await Json(await _admin.GetAsync("/api/admin/lhm/fans", Ct))).AsArray().Should().BeEmpty("the fake platform has no LibreHardwareMonitor");

            using var client = _server.CreateClient();
            (await client.GetAsync("/api/admin/lhm/fans", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task NetworkAdapters_ListsTheCards_HardwareAndConnectedFirst()
        {
            var adapters = (await Json(await _admin.GetAsync("/api/admin/network/adapters", Ct))).AsArray();

            adapters.Select(a => a!["name"]!.GetValue<string>()).Should().Equal("Ethernet", "Wi-Fi");
            adapters[0]!.ToJsonString().Should().Be("""{"id":"0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a01","name":"Ethernet","description":"Fake Gigabit Ethernet","connected":true,"hardware":true}""");
            adapters[1]!["connected"]!.GetValue<bool>().Should().BeFalse();
        }

        [Fact]
        public async Task NetworkAdapters_IsAnAdminCall()
        {
            using var client = _server.CreateClient();

            var response = await client.GetAsync("/api/admin/network/adapters", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task Settings_Usb_TurnsTheForwarderOn_AndThePanelThenNeedsTheKey()
        {
            var adb = _server.Services.GetRequiredService<FakeAdb>();
            adb.Found = @"C:sdkplatform-toolsadb.exe";
            using var withoutKey = _server.CreateClient();
            withoutKey.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            (await Json(await _admin.GetAsync("/api/admin/status", Ct)))["usb"]!["state"]!.GetValue<string>().Should().Be("off");

            var on = await _admin.PutAsync("/api/admin/settings", JsonBody("""{ "usb": { "autoForward": true } }"""), Ct);

            on.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(on))["settings"]!["usb"]!["autoForward"]!.GetValue<bool>().Should().BeTrue();
            JsonNode.Parse(File.ReadAllText(SettingsFile))!["Usb"]!.ToJsonString().Should().Be("""{"AutoForward":true}""");
            var usb = _server.Services.GetRequiredService<UsbForwarder>();
            await WaitUntil(() => usb.Status.State != UsbState.Off);
            var status = await Json(await _admin.GetAsync("/api/admin/status", Ct));
            status["usb"]!["adb"]!.GetValue<string>().Should().Be(@"C:sdkplatform-toolsadb.exe");
            var port = status["usb"]!["port"]!.GetValue<int>();
            status["usb"]!["manualCommand"]!.GetValue<string>().Should().Be($"adb reverse tcp:{port} tcp:{port}");
            (await withoutKey.GetAsync("/api/admin/status", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden, "a phone on USB comes as this computer");

            await _admin.PutAsync("/api/admin/settings", JsonBody("""{ "usb": { "autoForward": false } }"""), Ct);

            await WaitUntil(() => usb.Status.State == UsbState.Off);
            (await withoutKey.GetAsync("/api/admin/status", Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task Settings_PutInvalid_ListsEveryProblem_AndWritesNothing()
        {
            var response = await _admin.PutAsync("/api/admin/settings",
                JsonBody("""{ "Server": { "Port": 70000, "Prot": 1 }, "Demand": { "HttpLeaseSeconds": 0 } }"""), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            var problems = (await Json(response))["problems"]!.AsArray().Select(p => (string)p!).ToList();
            problems.Should().HaveCount(3);
            problems.Should().Contain(p => p.Contains("Server.Port")).And.Contain(p => p.Contains("Server.Prot")).And.Contain(p => p.Contains("HttpLeaseSeconds"));
            File.Exists(SettingsFile).Should().BeFalse();
        }

        [Fact]
        public async Task Settings_PutThresholds_IsRefusedAsUnknown()
        {
            var response = await _admin.PutAsync("/api/admin/settings",
                JsonBody("""{ "thresholds": { "cpu.usage": { "warning": 80, "critical": 95 } } }"""), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["problems"]!.AsArray().Should().ContainSingle().Which!.GetValue<string>().Should().Contain("Unknown setting 'thresholds'");
            File.Exists(SettingsFile).Should().BeFalse();
        }

        [Fact]
        public async Task Settings_AnOldFileWithThresholds_StillWorks_WithoutProblems()
        {
            File.WriteAllText(SettingsFile, """
                { "Server": { "Port": 5267 }, "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95, "Blink": false }, "cpu.temp": "off" } }
                """);
            (_server.Services.GetRequiredService<IConfiguration>() as IConfigurationRoot)!.Reload();

            var settings = await Json(await _admin.GetAsync("/api/admin/settings", Ct));

            settings["fileError"].Should().BeNull();
            settings["problems"]!.AsArray().Should().BeEmpty();

            var put = await _admin.PutAsync("/api/admin/settings", JsonBody("""{ "demand": { "httpLeaseSeconds": 20 } }"""), Ct);
            put.StatusCode.Should().Be(HttpStatusCode.OK);
            JsonNode.Parse(File.ReadAllText(SettingsFile))!["Thresholds"].Should().NotBeNull("the panel leaves sections it does not edit alone");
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
            var demand = _server.Services.GetRequiredService<DemandTracker>();
            File.WriteAllText(SettingsFile, """{ "Demand": { "HttpLeaseSeconds": 7 } }""");
            await WaitUntil(() => demand.LeaseDuration == TimeSpan.FromSeconds(7));

            File.WriteAllText(SettingsFile, """{ "Demand": { "HttpLeaseSeconds": 50""");
            JsonNode settings;
            var deadline = DateTime.UtcNow + Wait;
            do
            {
                settings = await Json(await _admin.GetAsync("/api/admin/settings", Ct));
            }
            while (settings["fileError"] is null && DateTime.UtcNow < deadline && await Delay());

            settings["fileError"]!.GetValue<string>().Should().Contain("not valid JSON");
            demand.LeaseDuration.Should().Be(TimeSpan.FromSeconds(7), "a half-written file changes nothing");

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
            list["folder"]!.GetValue<string>().Should().Be(DashboardsFolder);
        }

        [Fact]
        public async Task DashboardsDataAndLogsFolders_OpenInTheFileManager_OnlyFromThisComputer()
        {
            var opened = await _admin.PostAsync("/api/admin/dashboards/folder/open", null, Ct);

            opened.StatusCode.Should().Be(HttpStatusCode.NoContent);
            _server.Services.GetRequiredService<FakeFolderOpener>().Opened.Should().Equal(DashboardsFolder);

            (await _admin.PostAsync("/api/admin/data-folder/open", null, Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await _admin.PostAsync("/api/admin/logs/folder/open", null, Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            _server.Services.GetRequiredService<FakeFolderOpener>().Opened.Should().Equal(
                DashboardsFolder, _server.DataDirectory, Path.Combine(_server.DataDirectory, "logs"));

            using var phone = _server.CreateClient(); // no admin header: like a page of another site, or a phone
            (await phone.PostAsync("/api/admin/dashboards/folder/open", null, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await phone.PostAsync("/api/admin/data-folder/open", null, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await phone.PostAsync("/api/admin/logs/folder/open", null, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            _server.Services.GetRequiredService<FakeFolderOpener>().Opened.Should().HaveCount(3);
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
        public async Task Dashboard_PutOrDelete_WhileAnotherProgramHoldsTheFile_IsAConflictThatSaysWhy()
        {
            await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("desk", "Desk"), Ct);

            HttpResponseMessage put, delete;
            using (new FileStream(Path.Combine(DashboardsFolder, "desk.json"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                put = await _admin.PutAsync("/api/admin/dashboards/desk", DashboardBody("desk", "Desk, renamed"), Ct);
                delete = await _admin.DeleteAsync("/api/admin/dashboards/desk", Ct);
            }

            put.StatusCode.Should().Be(HttpStatusCode.Conflict);
            (await Json(put))["error"]!.GetValue<string>().Should().StartWith("desk.json could not be written").And.Contain("Another program");
            delete.StatusCode.Should().Be(HttpStatusCode.Conflict);
            (await Json(delete))["error"]!.GetValue<string>().Should().StartWith("desk.json could not be deleted");
            (await Json(await _admin.GetAsync("/api/dashboards/desk", Ct)))["name"]!.GetValue<string>().Should().Be("Desk");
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
        public async Task Dashboard_PutWithWidgetLevels_GivesValuesTheirWidgetStatusesAtOnce()
        {
            _server.Metrics.Fixed = new SystemMetrics(60, 50, 50, 1, 2, [new GpuMetrics(0, "GPU", 10, 40)]);
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["v"]?.GetValue<double>() == 60);

            var response = await _admin.PutAsync("/api/admin/dashboards/desk", JsonBody("""
                { "id": "desk", "name": "Desk", "pages": [ { "id": "p", "name": "P", "widgets": [
                  { "id": "low", "kind": "gauge", "bind": { "value": "cpu.usage" }, "config": { "warning": 50, "critical": 90 } },
                  { "id": "high", "kind": "value", "bind": { "value": "cpu.usage" }, "config": { "critical": 55 } } ] } ] }
                """), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Created);
            // Read once, without waiting: saving applies the levels before the response, not on the next poll.
            var values = (await Json(await _admin.GetAsync("/api/data?keys=cpu.usage", Ct)))["values"]!;
            values["cpu.usage"]!["w"]!.ToJsonString().Should().Be("""{"desk/low":"warning","desk/high":"critical"}""");

            (await _admin.DeleteAsync("/api/admin/dashboards/desk", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            values = (await Json(await _admin.GetAsync("/api/data?keys=cpu.usage", Ct)))["values"]!;
            values["cpu.usage"]!.AsObject().ContainsKey("w").Should().BeFalse("the default dashboard's CPU gauge warns at 80 only");
        }

        [Fact]
        public async Task Catalog_HasNoThresholdsAnyMore()
        {
            var catalog = await Json(await _admin.GetAsync("/api/catalog", Ct));

            catalog["keys"]!.AsArray().Should().OnlyContain(k => !k!.AsObject().ContainsKey("threshold"));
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

        private async Task<HubConnection> ConnectHubAsync(string device, Channel<bool>? changed = null, string? kind = null, string? app = null)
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
            // The panel connects with the viewer token, a phone with its own from pairing.
            var token = kind == "admin" ? _server.ViewerToken() : _server.PairDevice(device);
            await hub.InvokeAsync<JsonNode>("Hello", new { protocol = DeskProtocol.Version, device, kind, token, app }, Ct);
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

        private DefaultHttpContext Context(string? address, string host, bool withHeader, bool withKey)
        {
            var context = new DefaultHttpContext();
            context.Connection.RemoteIpAddress = address is null ? null : IPAddress.Parse(address);
            context.Request.Host = HostString.FromUriComponent(host);
            if (withHeader)
            {
                context.Request.Headers[AdminGuard.HeaderName] = "1";
            }

            if (withKey)
            {
                context.Request.Headers.Cookie = _server.AdminCookie();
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
