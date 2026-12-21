using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Server.Api;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// Browser pairing: the short code from the admin panel, exchanged for a session cookie (HttpOnly, Secure,
    /// SameSite=Strict, __Host-), which opens the device API and SignalR without a token in a header or message.
    /// </summary>
    public sealed class BrowserPairingTests : IAsyncLifetime
    {
        private const string Lan = "192.168.0.50";

        private readonly FakeServerFactory _server = new();
        private HttpClient? _admin;
        private HttpClient? _browser;
        private bool _browserEnabled;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private string DevicesFile => Path.Combine(_server.DataDirectory, "devices.json");

        private HttpClient AdminHttp
        {
            get
            {
                if (_admin is null)
                {
                    _admin = _server.CreateClient();
                    _admin.DefaultRequestHeaders.AddAdmin(_server);
                }

                return _admin;
            }
        }

        private HttpClient BrowserHttp
        {
            get
            {
                if (_browser is null)
                {
                    _browser = _server.CreateClient();
                    _browser.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, Lan);
                }

                return _browser;
            }
        }

        public ValueTask InitializeAsync() => ValueTask.CompletedTask;

        public async ValueTask DisposeAsync()
        {
            _admin?.Dispose();
            _browser?.Dispose();
            await _server.DisposeAsync();
        }

        [Fact]
        public async Task AdminCreatesAShortCode_AndTheBrowserExchangesItForACookie()
        {
            var code = await NewCodeAsync();
            code["code"]!.GetValue<string>().Should().MatchRegex("^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$");
            code["expiresAt"].Should().NotBeNull();
            code["addresses"].Should().BeOfType<JsonArray>();
            code["checkCode"]!.GetValue<string>().Should().Be(_server.Services.GetRequiredService<DeskDash.Server.Hosting.ServerCertificate>().CheckCode);

            var response = await PairBrowserAsync(code["code"]!.GetValue<string>(), "Safari on iPhone");

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var body = await Json(response);
            body["name"]!.GetValue<string>().Should().Be("Safari on iPhone");
            body.Should().NotContainKey("token", "the token lives only in the HttpOnly cookie");
            var cookie = response.Headers.GetValues("Set-Cookie").Single();
            cookie.Should().StartWith($"{BrowserSession.CookieName}=")
                .And.Contain("httponly")
                .And.Contain("secure")
                .And.Contain("samesite=strict")
                .And.Contain("path=/");
            var token = TokenOf(cookie);
            (await response.Content.ReadAsStringAsync(Ct)).Should().NotContain(token);
            File.ReadAllText(DevicesFile).Should().NotContain(token).And.Contain("\"kind\": \"browser\"");

            var registry = _server.Services.GetRequiredService<DeviceRegistry>();
            var device = registry.FindByToken(token)!;
            device.Kind.Should().Be(DeviceKind.Browser);
            device.Id.Should().Be(body["deviceId"]!.GetValue<string>());

            using var catalog = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token);
            var catalogResponse = await BrowserHttp.SendAsync(catalog, Ct);
            catalogResponse.StatusCode.Should().Be(HttpStatusCode.OK, "the cookie opens the device API");

            var muted = _server.Audio.GetVolume()!.IsMuted;
            using var action = await CookieRequestAsync(HttpMethod.Post, "/api/actions/audio.toggleMute", token);
            var actionResponse = await BrowserHttp.SendAsync(action, Ct);
            actionResponse.StatusCode.Should().Be(HttpStatusCode.OK, "light actions work for a browser");
            _server.Audio.GetVolume()!.IsMuted.Should().Be(!muted);
        }

        [Fact]
        public async Task TheBrowserCode_IsInASeparatePoolFromThePhoneCode()
        {
            var phone = await AdminHttp.PostAsync("/api/admin/pairing", null, Ct);
            phone.StatusCode.Should().Be(HttpStatusCode.OK);
            var browser = await NewCodeAsync();

            _server.Services.GetRequiredService<PairingCodes>().Current.Should().NotBeNull("the phone code stays");
            _server.Services.GetRequiredService<BrowserPairingCodes>().Current.Should().NotBeNull("the browser code is its own");
            (await PairBrowserAsync(browser["code"]!.GetValue<string>(), "Browser")).StatusCode.Should().Be(HttpStatusCode.OK);
            _server.Services.GetRequiredService<PairingCodes>().Current.Should().NotBeNull("pairing a browser does not use the phone code");
        }

        [Fact]
        public async Task TheBrowserCode_WorksOnce_AndWrongTriesEndIt()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();
            (await PairBrowserAsync(code, "Browser")).StatusCode.Should().Be(HttpStatusCode.OK);
            var again = await PairBrowserAsync(code, "Someone else");
            again.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(again))["code"]!.GetValue<string>().Should().Be("noCode");

            var fresh = (await NewCodeAsync())["code"]!.GetValue<string>();
            var wrong = fresh == "AAAAAAAA-AAAAAAAA" ? "BBBBBBBB-BBBBBBBB" : "AAAAAAAA-AAAAAAAA";
            for (var i = 1; i < BrowserPairingCodes.MaxWrongTries; i++)
            {
                (await Json(await PairBrowserAsync(wrong, "Guesser")))["code"]!.GetValue<string>().Should().Be("wrongCode");
            }

            var last = await PairBrowserAsync(wrong, "Guesser");
            last.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(last))["code"]!.GetValue<string>().Should().Be("tooManyTries");
            (await PairBrowserAsync(fresh, "Browser")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task CancellingTheBrowserCode_StopsIt()
        {
            var code = (await NewCodeAsync())["code"]!.GetValue<string>();

            (await AdminHttp.DeleteAsync("/api/admin/browsers/pairing", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);

            (await PairBrowserAsync(code, "Browser")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task TheCookie_IsRefusedFromAnotherOriginOrSite()
        {
            var token = CookieToken(await PairBrowserAsync((await NewCodeAsync())["code"]!.GetValue<string>(), "Browser"));

            using var evilOrigin = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token, origin: "https://evil.example");
            var badOrigin = await BrowserHttp.SendAsync(evilOrigin, Ct);
            badOrigin.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(badOrigin))["code"]!.GetValue<string>().Should().Be("crossSite");

            using var nullOrigin = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token, origin: "null");
            (await BrowserHttp.SendAsync(nullOrigin, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

            using var crossSite = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token, fetchSite: "cross-site");
            (await BrowserHttp.SendAsync(crossSite, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

            using var sameOrigin = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token, origin: "http://localhost", fetchSite: "same-origin");
            (await BrowserHttp.SendAsync(sameOrigin, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task ARevokedBrowser_LosesAccess_AndTheAdminListMarksItAsBrowser()
        {
            var token = CookieToken(await PairBrowserAsync((await NewCodeAsync())["code"]!.GetValue<string>(), "Safari on iPhone"));

            var listed = (await Json(await AdminHttp.GetAsync("/api/admin/devices", Ct)))["devices"]!.AsArray().Single()!;
            listed["kind"]!.GetValue<string>().Should().Be("browser");
            var id = listed["id"]!.GetValue<string>();

            (await AdminHttp.DeleteAsync($"/api/admin/devices/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);

            using var request = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token);
            (await BrowserHttp.SendAsync(request, Ct)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Fact]
        public async Task ABrowser_UnpairsItself_AndTheCookieIsCleared()
        {
            var token = CookieToken(await PairBrowserAsync((await NewCodeAsync())["code"]!.GetValue<string>(), "Browser"));

            using var unpair = await CookieRequestAsync(HttpMethod.Delete, "/api/devices/me", token);
            var response = await BrowserHttp.SendAsync(unpair, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.NoContent);
            response.Headers.Contains("Set-Cookie").Should().BeTrue("the browser is told to drop its session cookie");
            using var request = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token);
            (await BrowserHttp.SendAsync(request, Ct)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Fact]
        public async Task ABrowser_ConnectsToSignalRWithTheCookieOnly()
        {
            var token = CookieToken(await PairBrowserAsync((await NewCodeAsync())["code"]!.GetValue<string>(), "Safari"));
            await using var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                    options.Headers["Cookie"] = $"{BrowserSession.CookieName}={token}";
                })
                .Build();
            await hub.StartAsync(Ct);

            var welcome = await hub.InvokeAsync<JsonElement>("Hello", new { protocol = DeskProtocol.Version, device = "Safari" }, Ct);
            welcome.GetProperty("protocol").GetInt32().Should().Be(DeskProtocol.Version);
            await hub.InvokeAsync("Subscribe", new[] { "audio.volume" }, Ct);
            var muted = _server.Audio.GetVolume()!.IsMuted;
            var result = await hub.InvokeAsync<JsonElement>("Action", "audio.toggleMute", null, Ct);
            result.GetProperty("ok").GetBoolean().Should().BeTrue();
            _server.Audio.GetVolume()!.IsMuted.Should().Be(!muted);
        }

        [Fact]
        public async Task BrowserAccessIsOffByDefault_AndItsEndpointsAnswer404()
        {
            await using var off = new FakeServerFactory();
            using var admin = off.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(off);
            using var browser = off.CreateClient();
            browser.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, Lan);

            var createCode = await admin.PostAsync("/api/admin/browsers/pairing", null, Ct);
            var pair = await browser.PostAsJsonAsync("/api/pair/browser", new { code = "ABCD-EFGH", name = "Safari" }, Ct);

            createCode.StatusCode.Should().Be(HttpStatusCode.NotFound);
            pair.StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Fact]
        public async Task TurningBrowserAccessOff_StopsAnExistingBrowserSessionAtOnce()
        {
            var token = CookieToken(await PairBrowserAsync((await NewCodeAsync())["code"]!.GetValue<string>(), "Browser"));
            using var before = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token);
            (await BrowserHttp.SendAsync(before, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);

            var change = await AdminHttp.PutAsJsonAsync("/api/admin/settings", new { browser = new { enabled = false } }, Ct);
            change.StatusCode.Should().Be(HttpStatusCode.OK);
            using var after = await CookieRequestAsync(HttpMethod.Get, "/api/catalog", token);
            (await BrowserHttp.SendAsync(after, Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Fact]
        public async Task TheAdminBrowserPairing_IsRefusedFromAnotherComputer()
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/admin/browsers/pairing");
            request.Headers.AddAdmin(_server);

            var response = await BrowserHttp.SendAsync(request, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            _server.Services.GetRequiredService<BrowserPairingCodes>().Current.Should().BeNull();
        }

        [Theory]
        [InlineData("")]
        [InlineData("not json")]
        [InlineData("[1, 2]")]
        public async Task ABodyThatIsNotAnObject_IsRefused(string body)
        {
            await NewCodeAsync();
            var response = await BrowserHttp.PostAsync("/api/pair/browser", new StringContent(body, Encoding.UTF8, "text/plain"), Ct);

            response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Json(response))["error"]!.GetValue<string>().Should().Contain("\"code\"");
        }

        private async Task<JsonObject> NewCodeAsync()
        {
            if (!_browserEnabled)
            {
                var enable = await AdminHttp.PutAsJsonAsync("/api/admin/settings", new { browser = new { enabled = true } }, Ct);
                enable.StatusCode.Should().Be(HttpStatusCode.OK);
                _browserEnabled = true;
            }

            var response = await AdminHttp.PostAsync("/api/admin/browsers/pairing", null, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return await Json(response);
        }

        private Task<HttpResponseMessage> PairBrowserAsync(string code, string name) =>
            BrowserHttp.PostAsJsonAsync("/api/pair/browser", new { code, name }, Ct);

        private static string TokenOf(string setCookie)
        {
            var start = BrowserSession.CookieName.Length + 1;
            var end = setCookie.IndexOf(';', start);
            return end < 0 ? setCookie[start..] : setCookie[start..end];
        }

        private static string CookieToken(HttpResponseMessage response) => TokenOf(response.Headers.GetValues("Set-Cookie").Single());

        private static Task<HttpRequestMessage> CookieRequestAsync(
            HttpMethod method,
            string path,
            string token,
            string? origin = null,
            string? fetchSite = null)
        {
            var request = new HttpRequestMessage(method, path);
            request.Headers.Add("Cookie", $"{BrowserSession.CookieName}={token}");
            if (origin is not null)
            {
                request.Headers.Add("Origin", origin);
            }

            if (fetchSite is not null)
            {
                request.Headers.Add("Sec-Fetch-Site", fetchSite);
            }

            return Task.FromResult(request);
        }

        private static async Task<JsonObject> Json(HttpResponseMessage response) =>
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
    }
}
