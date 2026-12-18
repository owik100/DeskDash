using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>POST /api/pair, /api/admin/pairing and /api/admin/devices on the fake platform, a new server per test.</summary>
    public sealed class PairingApiTests : IAsyncLifetime
    {
        private const string Phone = "192.168.0.50";

        private readonly FakeServerFactory _server = new();
        private HttpClient? _adminClient;
        private HttpClient? _phoneClient;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private string DevicesFile => Path.Combine(_server.DataDirectory, "devices.json");

        /// <summary>The first client starts the server, so a test can prepare the data folder before.</summary>
        private HttpClient AdminHttp
        {
            get
            {
                if (_adminClient is null)
                {
                    _adminClient = _server.CreateClient();
                    _adminClient.DefaultRequestHeaders.AddAdmin(_server);
                }

                return _adminClient;
            }
        }

        private HttpClient PhoneHttp
        {
            get
            {
                if (_phoneClient is null)
                {
                    _phoneClient = _server.CreateClient();
                    _phoneClient.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, Phone);
                }

                return _phoneClient;
            }
        }

        public ValueTask InitializeAsync() => ValueTask.CompletedTask;

        public async ValueTask DisposeAsync()
        {
            _adminClient?.Dispose();
            _phoneClient?.Dispose();
            await _server.DisposeAsync();
        }

        [Fact]
        public async Task APhoneInTheLan_PairsWithTheCodeFromThePanel()
        {
            var code = await NewCodeAsync();
            code["code"]!.GetValue<string>().Should().MatchRegex("^[A-Z2-7]{26}$").And.HaveLength(26, "the long code in the QR link is 128 bits in base32");
            code["manualCode"]!.GetValue<string>().Should().MatchRegex("^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$").And.HaveLength(12);
            code["expiresAt"].Should().NotBeNull();
            code["addresses"].Should().BeOfType<JsonArray>();
            code["addresses"]!.AsArray().Select(a => a!.GetValue<string>()).Should().NotContain(a => a.Contains("//localhost:"), "the cable has its own address");
            code["usbAddress"]!.GetValue<string>().Should().MatchRegex(@"^https://localhost:[0-9]+$", "the cable is encrypted too");
            var certificate = _server.Services.GetRequiredService<DeskDash.Server.Hosting.ServerCertificate>();
            code["fingerprint"]!.GetValue<string>().Should().Be(certificate.Fingerprint, "the QR code pins the certificate");
            code["checkCode"]!.GetValue<string>().Should().Be(certificate.CheckCode);
            code["devPort"].Should().BeNull("plain HTTP is off outside development");

            var response = await PairAsync(code["code"]!.GetValue<string>(), "Pixel 7");

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var paired = await Json(response);
            paired["name"]!.GetValue<string>().Should().Be("Pixel 7");
            var token = paired["token"]!.GetValue<string>();
            var registry = _server.Services.GetRequiredService<DeviceRegistry>();
            registry.FindByToken(token)!.Id.Should().Be(paired["deviceId"]!.GetValue<string>());
            File.ReadAllText(DevicesFile).Should().NotContain(token);

            using var request = new HttpRequestMessage(HttpMethod.Get, "/api/catalog");
            request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
            (await PhoneHttp.SendAsync(request, Ct)).StatusCode.Should().Be(HttpStatusCode.OK, "the token opens the device API");
        }

        [Fact]
        public async Task TheCode_WorksOnce()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();
            (await PairAsync(code, "Pixel 7")).StatusCode.Should().Be(HttpStatusCode.OK);

            var again = await PairAsync(code, "Someone else");

            again.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(again))["code"]!.GetValue<string>().Should().Be("noCode");
            (await DevicesAsync()).Should().HaveCount(1);
        }

        [Fact]
        public async Task APairingCode_AcceptsTheManualCodeTypedWithHyphensAndLowercase()
        {
            var manual = (await NewCodeAsync())["manualCode"]!.GetValue<string>();
            var typed = string.Join('-', manual.Chunk(4).Select(c => new string(c))).ToLowerInvariant();

            var response = await PairAsync(typed, "Pixel 7");

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Json(response))["name"]!.GetValue<string>().Should().Be("Pixel 7");
        }

        [Fact]
        public async Task WithoutACode_NothingPairs()
        {
            var response = await PairAsync("123456", "Pixel 7");

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            var json = await Json(response);
            json["code"]!.GetValue<string>().Should().Be("noCode");
            json["error"]!.GetValue<string>().Should().Contain("admin panel");
            File.Exists(DevicesFile).Should().BeFalse();
        }

        [Fact]
        public async Task AWrongCode_IsRefused_AndTheLimitEndsTheCode()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();
            var wrong = code == "000000" ? "000001" : "000000";

            var first = await PairAsync(wrong, "Guesser");
            first.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(first))["code"]!.GetValue<string>().Should().Be("wrongCode");
            for (var i = 2; i < PairingCodes.MaxWrongTries; i++)
            {
                await PairAsync(wrong, "Guesser");
            }

            (await Json(await PairAsync(wrong, "Guesser")))["code"]!.GetValue<string>().Should().Be("tooManyTries");
            (await PairAsync(code, "Pixel 7")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task CancellingTheCode_StopsIt()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();

            (await AdminHttp.DeleteAsync("/api/admin/pairing", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);

            (await PairAsync(code, "Pixel 7")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Theory]
        [InlineData("")]
        [InlineData("not json")]
        [InlineData("[1, 2]")]
        public async Task ABodyThatIsNotAnObject_IsRefused(string body)
        {
            var response = await PhoneHttp.PostAsync("/api/pair", new StringContent(body, Encoding.UTF8, "text/plain"), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("\"code\"");
        }

        [Fact]
        public async Task TheBody_IsReadWhateverItsContentType()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();
            var body = new StringContent($$"""{ "code": "{{code}}", "name": "ESP32" }""", Encoding.UTF8, "text/plain");

            (await PhoneHttp.PostAsync("/api/pair", body, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task AnUnreadableDevicesFile_RefusesPairing_AndKeepsTheCode()
        {
            // Before the server starts: it reads devices.json once.
            Directory.CreateDirectory(_server.DataDirectory);
            File.WriteAllText(DevicesFile, "{ broken");
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();

            var response = await PairAsync(code, "Pixel 7");

            response.StatusCode.Should().Be(HttpStatusCode.Conflict);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("devices.json");
            File.ReadAllText(DevicesFile).Should().Be("{ broken");
            _server.Services.GetRequiredService<PairingCodes>().Current!.LongCode.Should().Be(code);

            var list = await Json(await AdminHttp.GetAsync("/api/admin/devices", Ct));
            list["fileError"]!.GetValue<string>().Should().Contain("devices.json");
        }

        // Admin: the paired devices

        [Fact]
        public async Task TheDevicesList_ShowsNoTokenOrHash()
        {
            var token = await PairPhoneAsync("Pixel 7");

            var response = await AdminHttp.GetAsync("/api/admin/devices", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var text = await response.Content.ReadAsStringAsync(Ct);
            text.Should().NotContain(token).And.NotContain(DeviceRegistry.HashOf(token)).And.NotContain("tokenHash");
            var device = (await DevicesAsync()).Single()!;
            device["name"]!.GetValue<string>().Should().Be("Pixel 7");
            device["pairedAt"].Should().NotBeNull();
            device["connected"]!.GetValue<bool>().Should().BeFalse("it paired over HTTP and has not connected yet");
        }

        [Fact]
        public async Task PutDevice_RenamesAndSetsTheDashboard()
        {
            await PairPhoneAsync("Pixel 7");
            var id = (await DevicesAsync()).Single()!["id"]!.GetValue<string>();

            var response = await AdminHttp.PutAsJsonAsync($"/api/admin/devices/{id}", new { name = "Desk phone", dashboardId = "pc-monitoring" }, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var device = (await DevicesAsync()).Single()!;
            device["name"]!.GetValue<string>().Should().Be("Desk phone");
            device["dashboardId"]!.GetValue<string>().Should().Be("pc-monitoring");
        }

        [Fact]
        public async Task PutDevice_RefusesAnUnknownDashboardAndAnEmptyName()
        {
            await PairPhoneAsync("Pixel 7");
            var id = (await DevicesAsync()).Single()!["id"]!.GetValue<string>();

            var dashboard = await AdminHttp.PutAsJsonAsync($"/api/admin/devices/{id}", new { name = "Phone", dashboardId = "nope" }, Ct);
            var name = await AdminHttp.PutAsJsonAsync($"/api/admin/devices/{id}", new { name = " " }, Ct);
            var missing = await AdminHttp.PutAsJsonAsync("/api/admin/devices/nope", new { name = "Phone" }, Ct);

            dashboard.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(dashboard))["error"]!.GetValue<string>().Should().Contain("nope");
            name.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            missing.StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await DevicesAsync()).Single()!["name"]!.GetValue<string>().Should().Be("Pixel 7");
        }

        [Fact]
        public async Task DeleteDevice_StopsItsToken()
        {
            var token = await PairPhoneAsync("Pixel 7");
            var id = (await DevicesAsync()).Single()!["id"]!.GetValue<string>();

            (await AdminHttp.DeleteAsync($"/api/admin/devices/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);

            _server.Services.GetRequiredService<DeviceRegistry>().FindByToken(token).Should().BeNull();
            (await DevicesAsync()).Should().BeEmpty();
            (await AdminHttp.DeleteAsync($"/api/admin/devices/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Theory]
        [InlineData("POST", "/api/admin/pairing")]
        [InlineData("DELETE", "/api/admin/pairing")]
        [InlineData("GET", "/api/admin/devices")]
        [InlineData("DELETE", "/api/admin/devices/x")]
        public async Task TheAdminPart_IsRefusedFromAnotherComputer(string method, string path)
        {
            using var request = new HttpRequestMessage(new HttpMethod(method), path);
            request.Headers.AddAdmin(_server);

            var response = await PhoneHttp.SendAsync(request, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            _server.Services.GetRequiredService<PairingCodes>().Current.Should().BeNull();
        }

        [Fact]
        public async Task ManualPairing_ProvesTheCertificateWithTheManualCode_ThenPairs()
        {
            var code = await NewCodeAsync();
            var manual = code["manualCode"]!.GetValue<string>();
            var fingerprint = code["fingerprint"]!.GetValue<string>();
            const string nonce = "00112233445566778899aabbccddeeff";

            var proofResponse = await PhoneHttp.PostAsJsonAsync("/api/pair/proof", new { nonce }, Ct);

            proofResponse.StatusCode.Should().Be(HttpStatusCode.OK);
            var proof = (await Json(proofResponse))["proof"]!.GetValue<string>();
            using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(manual));
            proof.Should().Be(Convert.ToHexStringLower(hmac.ComputeHash(Encoding.UTF8.GetBytes(nonce + fingerprint))));

            (await PairAsync(manual, "Pixel 7")).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task TheProof_CountsTowardTheLimit_AndTheLimitEndsTheSession()
        {
            var code = await NewCodeAsync();
            var nonce = new string('a', 32);

            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                (await ProofAsync(nonce)).StatusCode.Should().Be(HttpStatusCode.OK);
            }

            var last = await ProofAsync(nonce);
            last.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(last))["code"]!.GetValue<string>().Should().Be("tooManyTries");
            (await PairAsync(code["code"]!.GetValue<string>(), "Pixel 7")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task WithoutACode_NoProofIsGiven()
        {
            var response = await ProofAsync(new string('a', 32));

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(response))["code"]!.GetValue<string>().Should().Be("noCode");
        }

        [Theory]
        [InlineData("")]
        [InlineData("xyz")]
        [InlineData("00112233445566778899aabbccddee")]
        [InlineData("00112233445566778899aabbccddeeff00")]
        public async Task TheProof_RefusesANonceThatIsNot16Bytes(string nonce)
        {
            await NewCodeAsync();

            var response = await ProofAsync(nonce);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("nonce");
            _server.Services.GetRequiredService<PairingCodes>().Current.Should().NotBeNull("a malformed request is not a try");
        }

        [Fact]
        public async Task WithDevHttp_ThePairingCodeSaysThePlainHttpPort()
        {
            await using var server = new FakeServerFactory { DevHttp = true };
            using var admin = server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(server);

            var response = await admin.PostAsync("/api/admin/pairing", null, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var code = await Json(response);
            code["devPort"]!.GetValue<int>().Should().Be(UserData.DefaultPort);
        }

        [Theory]
        [InlineData("/app?pair=ABCDEFGHJKLMNPQRSTUVWXYZ&fp=0123456789abcdef")]
        [InlineData("/app/")]
        public async Task TheLinkInTheQrCode_OpensAPageThatSaysToUseTheApp(string path)
        {
            var response = await PhoneHttp.GetAsync(path, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            response.Content.Headers.ContentType!.MediaType.Should().Be("text/html");
            var html = await response.Content.ReadAsStringAsync(Ct);
            html.Should().Contain("DeskDash app")
                .And.Contain("certificate", "the browser's warning is expected")
                .And.Contain("12-character")
                .And.NotContain("ABCDEFGHJKLMNPQRSTUVWXYZ", "the page never repeats the code");
        }

        private async Task<JsonObject> NewCodeAsync()
        {
            var response = await AdminHttp.PostAsync("/api/admin/pairing", null, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return await Json(response);
        }

        private Task<HttpResponseMessage> PairAsync(string code, string name) =>
            PhoneHttp.PostAsJsonAsync("/api/pair", new { code, name }, Ct);

        private Task<HttpResponseMessage> ProofAsync(string nonce) =>
            PhoneHttp.PostAsJsonAsync("/api/pair/proof", new { nonce }, Ct);

        /// <summary>Pairs a device the way the phone will, and returns its token.</summary>
        private async Task<string> PairPhoneAsync(string name)
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();
            var response = await PairAsync(code, name);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return (await Json(response))["token"]!.GetValue<string>();
        }

        private async Task<JsonArray> DevicesAsync() =>
            (await Json(await AdminHttp.GetAsync("/api/admin/devices", Ct)))["devices"]!.AsArray();

        private static async Task<JsonObject> Json(HttpResponseMessage response) =>
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
    }
}
