using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Keyboard shortcuts through the whole server, on the fake platform: nothing is pressed.</summary>
    public sealed class ShortcutsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private FakeKeyboard Keyboard => _server.Services.GetRequiredService<FakeKeyboard>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        private static async Task<JsonNode> Json(HttpResponseMessage response)
        {
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;
        }

        private static async Task<string> Add(HttpClient admin, object shortcut) =>
            (await Json(await admin.PostAsJsonAsync("/api/admin/shortcuts", shortcut, Ct)))["id"]!.GetValue<string>();

        private static Task<HttpResponseMessage> Press(HttpClient client, string id) => client.PostAsJsonAsync("/api/actions/shortcuts.press", new { value = id }, Ct);

        [Fact]
        public async Task ADevice_PressesAShortcut_OnlyWhileThePanelAllowsIt()
        {
            using var admin = Admin();
            using var phone = _server.CreateDeviceClient();
            var id = await Add(admin, new { name = "Copy", keys = "ctrl+c", icon = "copy" });

            (await Press(phone, id)).StatusCode.Should().Be(HttpStatusCode.OK);
            Keyboard.Pressed.Should().Equal("Ctrl+C");

            var device = _server.Services.GetRequiredService<DeviceRegistry>().All().Single();
            await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = device.Name, strongActions = false }, Ct);
            (await Press(phone, id)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            Keyboard.Pressed.Should().HaveCount(1);
        }

        [Fact]
        public async Task AShortcut_IsAdded_ChangedAndRemoved()
        {
            using var admin = Admin();
            var id = await Add(admin, new { name = "Copy", keys = "Ctrl+C", icon = "copy" });

            var changed = await Json(await admin.PutAsJsonAsync($"/api/admin/shortcuts/{id}", new { name = "Cut", keys = "Ctrl+X" }, Ct));
            changed.ToJsonString().Should().Be(new JsonObject { ["id"] = id, ["name"] = "Cut", ["keys"] = "Ctrl+X" }.ToJsonString());

            var values = await _server.WaitForDataAsync("shortcuts.list", v => v["shortcuts.list"]?["v"] is JsonArray { Count: 1 });
            values["shortcuts.list"]!["v"]![0]!["keys"]!.GetValue<string>().Should().Be("Ctrl+X");

            (await admin.PutAsJsonAsync("/api/admin/shortcuts/nope", new { keys = "F1" }, Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.DeleteAsync($"/api/admin/shortcuts/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await admin.DeleteAsync($"/api/admin/shortcuts/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.GetStringAsync("/api/admin/shortcuts", Ct)).Should().Be("[]");
        }

        [Theory]
        [InlineData(null, null)]
        [InlineData("Ctrl", null)]
        [InlineData("type this", null)]
        [InlineData("Ctrl+Alt+Delete", null)]
        [InlineData("Win+L", null)]
        [InlineData("F5", "../icon")]
        public async Task WhatCantBePressed_IsNotAdded(string? keys, string? icon)
        {
            using var admin = Admin();

            (await admin.PostAsJsonAsync("/api/admin/shortcuts", new { name = "x", keys, icon }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await admin.GetStringAsync("/api/admin/shortcuts", Ct)).Should().Be("[]");
        }

        [Fact]
        public async Task ADevice_CantAddToTheList()
        {
            using var phone = _server.CreateDeviceClient();

            (await phone.PostAsJsonAsync("/api/admin/shortcuts", new { keys = "F5" }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
    }
}
