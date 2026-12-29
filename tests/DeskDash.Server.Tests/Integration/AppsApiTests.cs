using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Platform.Fake;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Apps through the whole server, on the fake platform: nothing is started.</summary>
    public sealed class AppsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private FakeAppLauncher Launcher => _server.Services.GetRequiredService<FakeAppLauncher>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        private static async Task<JsonNode> Json(HttpResponseMessage response) => JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;

        private static async Task<string> AddObs(HttpClient admin)
        {
            var response = await admin.PostAsJsonAsync("/api/admin/apps", new { target = FakeAppLauncher.Obs }, Ct);
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return (await Json(response))["id"]!.GetValue<string>();
        }

        private async Task Allow(HttpClient admin, bool allowed)
        {
            var device = _server.Services.GetRequiredService<DeviceRegistry>().All().Single();
            var response = await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = device.Name, strongActions = allowed }, Ct);
            (await Json(response))["strongActions"]!.GetValue<bool>().Should().Be(allowed);
        }

        private static Task<HttpResponseMessage> Open(HttpClient client, string id) => client.PostAsJsonAsync("/api/actions/apps.open", new { value = id }, Ct);

        [Fact]
        public async Task ADevice_OpensAnApp_OnlyWhileThePanelAllowsIt()
        {
            using var admin = Admin();
            using var phone = _server.CreateDeviceClient();
            var id = await AddObs(admin);
            (await Json(await phone.GetAsync("/api/devices/me", Ct)))["strongActions"]!.GetValue<bool>().Should().BeTrue("the app may from the start");
            await Allow(admin, false);

            var refused = await Open(phone, id);
            refused.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(refused))["error"]!.GetValue<string>().Should().Contain("Go to Devices");
            Launcher.Asked.Should().BeEmpty();

            await Allow(admin, true);
            (await Open(phone, id)).StatusCode.Should().Be(HttpStatusCode.OK);
            Launcher.Asked.Should().Equal($"start {FakeAppLauncher.Obs}");

            await Allow(admin, false);
            (await Open(phone, id)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task AnOpenConnection_FollowsThePanel_WithoutConnectingAgain()
        {
            using var admin = Admin();
            var token = _server.PairDevice();
            var id = await AddObs(admin);
            await using var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                })
                .Build();
            await hub.StartAsync(Ct);
            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = DeskProtocol.Version, device = "Pixel 7", token }, Ct);
            Task<JsonElement> OpenIt() => hub.InvokeAsync<JsonElement>("Action", "apps.open", new { value = id }, Ct);
            await Allow(admin, false);

            await FluentActions.Awaiting(OpenIt).Should().ThrowAsync<HubException>().WithMessage("*Go to Devices*");

            await Allow(admin, true);
            (await OpenIt()).GetProperty("ok").GetBoolean().Should().BeTrue();

            await Allow(admin, false);
            await FluentActions.Awaiting(OpenIt).Should().ThrowAsync<HubException>();
            Launcher.Asked.Should().HaveCount(1);
        }

        [Fact]
        public async Task RenamingADevice_LeavesWhatItMayDo()
        {
            using var admin = Admin();
            _server.PairDevice();
            await Allow(admin, false);
            var device = _server.Services.GetRequiredService<DeviceRegistry>().All().Single();

            var renamed = await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = "Desk" }, Ct);

            (await Json(renamed))["strongActions"]!.GetValue<bool>().Should().BeFalse();
        }

        [Fact]
        public async Task TheList_ReachesTheDevice_WithAnIconToFetch()
        {
            using var admin = Admin();
            await AddObs(admin);

            var values = await _server.WaitForDataAsync("apps.list", v => v["apps.list"]?["v"] is JsonArray { Count: 1 });

            var app = values["apps.list"]!["v"]![0]!;
            app["name"]!.GetValue<string>().Should().Be("OBS Studio");
            using var anyone = _server.CreateClient();
            var icon = await anyone.GetAsync($"/api/apps/icon/{app["icon"]!.GetValue<string>()}", Ct);
            icon.Content.Headers.ContentType!.MediaType.Should().Be("image/png");
            (await anyone.GetAsync("/api/apps/icon/0123456789abcdef0123456789abcdef", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        [Fact]
        public async Task AProgramByItsPath_IsAdded_ChangedAndRemoved()
        {
            using var admin = Admin();

            var added = await Json(await admin.PostAsJsonAsync("/api/admin/apps", new { target = "\"C:\\Tools\\tool.exe\"", arguments = "--one" }, Ct));
            (added["name"]!.GetValue<string>(), added["kind"]!.GetValue<string>(), added["target"]!.GetValue<string>()).Should().Be(("tool", "file", @"C:\Tools\tool.exe"));

            var id = added["id"]!.GetValue<string>();
            var changed = await Json(await admin.PutAsJsonAsync($"/api/admin/apps/{id}", new { name = "Tool", arguments = "" }, Ct));
            (changed["id"]!.GetValue<string>(), changed["name"]!.GetValue<string>(), changed["arguments"]).Should().Be((id, "Tool", null));

            (await admin.DeleteAsync($"/api/admin/apps/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await admin.DeleteAsync($"/api/admin/apps/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.GetStringAsync("/api/admin/apps", Ct)).Should().Be("[]");
        }

        [Theory]
        [InlineData(@"C:\Scripts\clean.bat", "clean", true)]
        [InlineData(@"C:\Scripts\clean.ps1", "clean", false)]
        [InlineData(@"C:\notes.txt", "notes", false)]
        [InlineData(@"C:\Tools\", "Tools", false)]
        [InlineData(@"C:\", @"C:\", false)]
        public async Task AnyFileOrFolder_IsAddedByItsPath(string target, string name, bool takesArguments)
        {
            using var admin = Admin();

            var added = await Json(await admin.PostAsJsonAsync("/api/admin/apps", new { target }, Ct));

            (added["name"]!.GetValue<string>(), added["target"]!.GetValue<string>(), added["takesArguments"]!.GetValue<bool>()).Should().Be((name, target, takesArguments));
        }

        [Fact]
        public async Task APage_GetsItsHttps_AndTheNameOfItsSite()
        {
            using var admin = Admin();

            var page = await Json(await admin.PostAsJsonAsync("/api/admin/apps", new { target = "example.com/start" }, Ct));

            (page["name"]!.GetValue<string>(), page["kind"]!.GetValue<string>(), page["target"]!.GetValue<string>()).Should().Be(("example.com", "web", "https://example.com/start"));
        }

        [Theory]
        [InlineData(null, null)]
        [InlineData(@"C:\missing.bat", null)]
        [InlineData(@"..\notes.txt", null)]
        [InlineData("calc", null)]
        [InlineData(@"C:\notes.txt", "--one")]
        [InlineData(@"C:\missing.exe", null)]
        [InlineData(@"shell:AppsFolder\Not.Installed", null)]
        [InlineData("https://example.com/", "--one")]
        [InlineData(@"C:\OBS.lnk", "--one")]
        public async Task WhatCantBeOpened_IsNotAdded(string? target, string? arguments)
        {
            using var admin = Admin();

            (await admin.PostAsJsonAsync("/api/admin/apps", new { target, arguments }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await admin.GetStringAsync("/api/admin/apps", Ct)).Should().Be("[]");
        }

        [Fact]
        public async Task AnAppsOwnIcon_IsTaken_Served_AndGoesWithTheApp()
        {
            using var admin = Admin();
            var id = await AddObs(admin);
            byte[] png = [0x89, .. "PNG\r\n"u8, 0x1A, 0x0A, 0, 0, 0, 13, .. "IHDR"u8, 0, 0, 0, 192, 0, 0, 0, 192, 8, 6, 0, 0, 0];
            Task<HttpResponseMessage> Send(string app, byte[] body) => admin.PutAsync($"/api/admin/apps/{app}/icon", new ByteArrayContent(body), Ct);

            (await Send(id, "not a picture, whatever it says of itself"u8.ToArray())).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await Send(id, new byte[600 * 1024])).StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
            (await Send("nope", png)).StatusCode.Should().Be(HttpStatusCode.NotFound);

            var changed = await Json(await Send(id, png));
            changed["ownIcon"]!.GetValue<bool>().Should().BeTrue();
            (await admin.GetByteArrayAsync($"/api/apps/icon/{changed["icon"]!.GetValue<string>()}", Ct)).Should().Equal(png);

            var usual = await Json(await admin.DeleteAsync($"/api/admin/apps/{id}/icon", Ct));
            usual["ownIcon"]!.GetValue<bool>().Should().BeFalse();
            usual["icon"]!.GetValue<string>().Should().NotBe(changed["icon"]!.GetValue<string>());

            await Send(id, png);
            var folder = _server.Services.GetRequiredService<AppPaths>().AppIconsDirectory;
            Directory.GetFiles(folder).Should().HaveCount(1);
            await admin.DeleteAsync($"/api/admin/apps/{id}", Ct);
            Directory.GetFiles(folder).Should().BeEmpty();
        }

        [Fact]
        public async Task ADevice_CantAddToTheList_EvenWhenAllowedToOpen()
        {
            using var admin = Admin();
            using var phone = _server.CreateDeviceClient();
            await Allow(admin, true);

            (await phone.PostAsJsonAsync("/api/admin/apps", new { target = FakeAppLauncher.Obs }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await phone.GetAsync("/api/admin/apps/installed", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task TheStartMenu_IsThereToChooseFrom()
        {
            using var admin = Admin();

            var apps = JsonNode.Parse(await admin.GetStringAsync("/api/admin/apps/installed", Ct))!.AsArray();

            apps.Select(a => a!["name"]!.GetValue<string>()).Should().Contain("OBS Studio");
        }
    }
}
