using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Server.Api.Admin;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Only paired devices (and the admin panel) get data and run actions, over HTTP and SignalR.</summary>
    public sealed class DeviceAccessTests : IAsyncLifetime
    {
        private const string Lan = "192.168.0.50";

        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public ValueTask InitializeAsync() => ValueTask.CompletedTask;

        public async ValueTask DisposeAsync() => await _server.DisposeAsync();

        public static TheoryData<string, string> DeviceApi => new()
        {
            { "GET", "/api/catalog" },
            { "GET", "/api/data?keys=cpu.usage" },
            { "GET", "/api/dashboards" },
            { "GET", "/api/dashboards/pc-monitoring" },
            { "POST", "/api/actions/audio.toggleMute" },
        };

        // HTTP

        [Theory]
        [MemberData(nameof(DeviceApi))]
        public async Task WithoutAToken_TheDeviceApiIsRefused(string method, string path)
        {
            var response = await SendAsync(method, path, token: null);

            response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
            var json = await Json(response);
            json["code"]!.GetValue<string>().Should().Be("notPaired");
            json["error"]!.GetValue<string>().Should().Contain("not paired");
        }

        [Theory]
        [MemberData(nameof(DeviceApi))]
        public async Task WithAWrongToken_TheDeviceApiIsRefused(string method, string path)
        {
            (await SendAsync(method, path, token: "made-up")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Theory]
        [MemberData(nameof(DeviceApi))]
        public async Task APairedDevice_GetsTheDeviceApi(string method, string path)
        {
            (await SendAsync(method, path, _server.PairDevice())).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        [Fact]
        public async Task AnUnauthorizedAction_ChangesNothing()
        {
            var muted = _server.Audio.GetVolume()!.IsMuted;

            await SendAsync("POST", "/api/actions/audio.toggleMute", token: null);

            _server.Audio.GetVolume()!.IsMuted.Should().Be(muted);
        }

        [Fact]
        public async Task TheViewerToken_ReadsButRunsNoAction()
        {
            var viewer = _server.ViewerToken();
            var muted = _server.Audio.GetVolume()!.IsMuted;

            (await SendAsync("GET", "/api/catalog", viewer)).StatusCode.Should().Be(HttpStatusCode.OK);
            var action = await SendAsync("POST", "/api/actions/audio.toggleMute", viewer);

            action.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(action))["code"]!.GetValue<string>().Should().Be("readOnly");
            _server.Audio.GetVolume()!.IsMuted.Should().Be(muted);
        }

        [Fact]
        public async Task TheViewerToken_IsNewAtEveryStart()
        {
            await using var other = new FakeServerFactory();

            other.ViewerToken().Should().NotBe(_server.ViewerToken());
        }

        [Fact]
        public async Task TheAdminPanel_ReadsWithItsHeader_OnThisComputerOnly()
        {
            using var local = new HttpRequestMessage(HttpMethod.Get, "/api/catalog");
            local.Headers.Add(AdminGuard.HeaderName, "1");
            using var remote = new HttpRequestMessage(HttpMethod.Get, "/api/catalog");
            remote.Headers.Add(AdminGuard.HeaderName, "1");
            remote.Headers.Add(FakeServerFactory.RemoteAddressHeader, Lan);
            using var client = _server.CreateClient();

            (await client.SendAsync(local, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            (await client.SendAsync(remote, Ct)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Fact]
        public async Task AnUnpairedDevice_LosesAccessAtOnce()
        {
            var token = _server.PairDevice();
            (await SendAsync("GET", "/api/catalog", token)).StatusCode.Should().Be(HttpStatusCode.OK);
            var registry = _server.Services.GetRequiredService<DeviceRegistry>();

            registry.Remove(registry.FindByToken(token)!.Id);

            (await SendAsync("GET", "/api/catalog", token)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        }

        [Fact]
        public async Task TheViewerToken_IsGivenToTheAdminPanelOnly()
        {
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            using var remote = new HttpRequestMessage(HttpMethod.Post, "/api/admin/viewer-token");
            remote.Headers.Add(AdminGuard.HeaderName, "1");
            remote.Headers.Add(FakeServerFactory.RemoteAddressHeader, Lan);

            var token = (await Json(await admin.PostAsync("/api/admin/viewer-token", null, Ct)))["token"]!.GetValue<string>();

            token.Should().Be(_server.ViewerToken());
            (await admin.SendAsync(remote, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        // SignalR

        [Theory]
        [InlineData(null)]
        [InlineData("made-up")]
        public async Task Hello_WithoutAValidToken_IsRefused(string? token)
        {
            await using var hub = await StartHubAsync();

            var hello = () => hub.InvokeAsync<JsonElement>("Hello", new { protocol = 1, device = "stranger", token }, Ct);

            (await hello.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain("not paired");
            var subscribe = () => hub.InvokeAsync("Subscribe", new[] { "cpu.usage" }, Ct);
            await subscribe.Should().ThrowAsync<HubException>();
        }

        [Fact]
        public async Task APairedDevice_IsListedUnderItsPairedName()
        {
            var registry = _server.Services.GetRequiredService<DeviceRegistry>();
            var paired = registry.Add("Pixel 7");
            await using var hub = await StartHubAsync();

            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = 1, device = "whatever it says", token = paired.Token }, Ct);

            var device = (await StatusDevicesAsync()).Should().ContainSingle().Subject!;
            device["device"]!.GetValue<string>().Should().Be("Pixel 7");
            device["deviceId"]!.GetValue<string>().Should().Be(paired.Device.Id);

            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            var listed = (await Json(await admin.GetAsync("/api/admin/devices", Ct)))["devices"]!.AsArray().Single()!;
            listed["connected"]!.GetValue<bool>().Should().BeTrue();
            listed["address"]!.GetValue<string>().Should().Be("127.0.0.1");
        }

        [Fact]
        public async Task TheViewer_ReadsButRunsNoAction_AndIsNotListed()
        {
            await using var hub = await StartHubAsync();
            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = 1, device = "Admin panel", kind = "admin", token = _server.ViewerToken() }, Ct);

            await hub.InvokeAsync("Subscribe", new[] { "cpu.usage" }, Ct);
            var action = () => hub.InvokeAsync<JsonElement>("Action", "audio.toggleMute", null, Ct);

            (await action.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain("only read");
            (await StatusDevicesAsync()).Should().BeEmpty();
        }

        [Fact]
        public async Task UnpairingInThePanel_ClosesTheDevicesConnection()
        {
            var registry = _server.Services.GetRequiredService<DeviceRegistry>();
            var paired = registry.Add("Pixel 7");
            await using var hub = await StartHubAsync();
            var closed = new TaskCompletionSource();
            hub.Closed += _ =>
            {
                closed.TrySetResult();
                return Task.CompletedTask;
            };
            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = 1, device = "Pixel 7", token = paired.Token }, Ct);
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");

            (await admin.DeleteAsync($"/api/admin/devices/{paired.Device.Id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);

            await closed.Task.WaitAsync(TimeSpan.FromSeconds(5), Ct);
            (await StatusDevicesAsync()).Should().BeEmpty();
        }

        private async Task<HttpResponseMessage> SendAsync(string method, string path, string? token)
        {
            using var client = _server.CreateClient();
            using var request = new HttpRequestMessage(new HttpMethod(method), path);
            request.Headers.Add(FakeServerFactory.RemoteAddressHeader, Lan);
            if (token is not null)
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            }

            return await client.SendAsync(request, Ct);
        }

        private async Task<HubConnection> StartHubAsync()
        {
            var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                })
                .Build();
            await hub.StartAsync(Ct);
            return hub;
        }

        private async Task<JsonArray> StatusDevicesAsync()
        {
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.Add(AdminGuard.HeaderName, "1");
            return (await Json(await admin.GetAsync("/api/admin/status", Ct)))["devices"]!.AsArray();
        }

        private static async Task<JsonObject> Json(HttpResponseMessage response) =>
            JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
    }
}
