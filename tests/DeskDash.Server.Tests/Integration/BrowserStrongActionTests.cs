using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Devices;
using DeskDash.Server.Api;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// Actions marked Strong are refused for a browser session over HTTP and SignalR until the panel allows them, while the
    /// phone app with its bearer token may run them at once; other actions work for the browser all the time.
    /// </summary>
    public sealed class BrowserStrongActionTests
    {
        private const string Lan = "192.168.0.50";

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private sealed class TestStrongAction : IActionHandler
        {
            public ActionInfo Info { get; } = new("test.strong", "A strong test action", Class: ActionClass.Strong);

            public bool Ran { get; set; }

            public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
            {
                Ran = true;
                return ValueTask.FromResult(ActionOutcome.Success);
            }
        }

        private sealed class StrongActionFactory : FakeServerFactory
        {
            protected override void ConfigureWebHost(IWebHostBuilder builder)
            {
                base.ConfigureWebHost(builder);
                builder.ConfigureTestServices(services =>
                {
                    services.AddSingleton<TestStrongAction>();
                    services.AddSingleton<IActionHandler>(sp => sp.GetRequiredService<TestStrongAction>());
                });
            }
        }

        [Fact]
        public async Task ABrowser_RunsAStrongAction_OnlyOnceAllowed_AndAnAppAtOnce()
        {
            await using var server = new StrongActionFactory();
            using var admin = server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(server);
            (await admin.PutAsJsonAsync("/api/admin/settings", new { browser = new { enabled = true } }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);

            // The browser pairs with the same code as the phone.
            var browserCode = await NewCodeAsync(admin);
            using var browser = server.CreateClient();
            browser.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, Lan);
            var paired = await browser.PostAsJsonAsync("/api/pair/browser", new { code = browserCode, name = "Safari" }, Ct);
            paired.StatusCode.Should().Be(HttpStatusCode.OK);
            var cookie = paired.Headers.GetValues("Set-Cookie").Single();
            var start = BrowserSession.CookieName.Length + 1;
            var end = cookie.IndexOf(';', start);
            var token = end < 0 ? cookie[start..] : cookie[start..end];

            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/actions/test.strong");
            request.Headers.Add("Cookie", $"{BrowserSession.CookieName}={token}");
            var refused = await browser.SendAsync(request, Ct);
            refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            var refusal = JsonNode.Parse(await refused.Content.ReadAsStringAsync(Ct))!.AsObject();
            refusal["code"]!.GetValue<string>().Should().Be("notAllowed");
            refusal["error"]!.GetValue<string>().Should().Contain("Go to Devices");
            server.Services.GetRequiredService<TestStrongAction>().Ran.Should().BeFalse();

            await using var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                    options.Headers["Cookie"] = $"{BrowserSession.CookieName}={token}";
                })
                .Build();
            await hub.StartAsync(Ct);
            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = DeskProtocol.Version, device = "Safari" }, Ct);
            var call = () => hub.InvokeAsync<JsonElement>("Action", "test.strong", null, Ct);
            await call.Should().ThrowAsync<HubException>().WithMessage("*Go to Devices*");
            server.Services.GetRequiredService<TestStrongAction>().Ran.Should().BeFalse();

            // An action the browser may run still works.
            using var light = new HttpRequestMessage(HttpMethod.Post, "/api/actions/audio.toggleMute");
            light.Headers.Add("Cookie", $"{BrowserSession.CookieName}={token}");
            var muted = server.Audio.GetVolume()!.IsMuted;
            (await browser.SendAsync(light, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            server.Audio.GetVolume()!.IsMuted.Should().Be(!muted);

            // Allowed in the panel, on the same connection.
            var action = server.Services.GetRequiredService<TestStrongAction>();
            var session = server.Services.GetRequiredService<DeviceRegistry>().All().Single();
            session.Kind.Should().Be(DeviceKind.Browser);
            (await admin.PutAsJsonAsync($"/api/admin/devices/{session.Id}", new { name = "Safari", strongActions = true }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await call()).GetProperty("ok").GetBoolean().Should().BeTrue();
            action.Ran.Should().BeTrue();
            action.Ran = false;

            // The phone app (bearer token) may run it without that.
            var appCode = await NewCodeAsync(admin);
            using var phone = server.CreateClient();
            phone.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, Lan);
            var appPaired = await phone.PostAsJsonAsync("/api/pair", new { code = appCode, name = "Pixel 7" }, Ct);
            appPaired.StatusCode.Should().Be(HttpStatusCode.OK);
            var appToken = JsonNode.Parse(await appPaired.Content.ReadAsStringAsync(Ct))!["token"]!.GetValue<string>();
            using var appRequest = new HttpRequestMessage(HttpMethod.Post, "/api/actions/test.strong");
            appRequest.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", appToken);
            (await phone.SendAsync(appRequest, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            action.Ran.Should().BeTrue();
        }

        private static async Task<string> NewCodeAsync(HttpClient admin)
        {
            var response = await admin.PostAsync("/api/admin/pairing", null, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!["code"]!.GetValue<string>();
        }
    }
}
