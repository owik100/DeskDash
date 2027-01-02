using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Fake;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The mouse through the whole server, on the fake platform: nothing moves.</summary>
    public sealed class MouseApiTests : IAsyncDisposable
    {
        private static readonly object[] Click = [new { @do = "press", button = "left" }, new { @do = "release", button = "left" }];

        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private FakeMouse Mouse => _server.Services.GetRequiredService<FakeMouse>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private async Task<HubConnection> Connect(string token)
        {
            var hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                })
                .Build();
            await hub.StartAsync(Ct);
            await hub.InvokeAsync<JsonElement>("Hello", new { protocol = DeskProtocol.Version, device = "phone", token }, Ct);
            return hub;
        }

        private static Task<JsonElement> Send(HubConnection hub, params object[] steps) => hub.InvokeCoreAsync<JsonElement>("Mouse", [steps], Ct);

        private async Task<JsonNode> Allow(object change)
        {
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(_server);
            var device = _server.Services.GetRequiredService<DeviceRegistry>().All().Single();
            var response = await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", change, Ct);
            response.EnsureSuccessStatusCode();
            return JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;
        }

        [Fact]
        public async Task ADevice_MovesTheMouse_OnlyWhileThePanelAllowsIt()
        {
            await using var hub = await Connect(_server.PairDevice());

            // The app too, and whatever else it may: it is a switch of its own.
            var refused = () => Send(hub, Click);
            await refused.Should().ThrowAsync<HubException>().WithMessage("*turn on Mouse*");
            Mouse.Steps.Should().BeEmpty();

            (await Allow(new { name = "phone", controlsMouse = true }))["controlsMouse"]!.GetValue<bool>().Should().BeTrue();
            (await Send(hub, new { @do = "move", x = 4, y = -2 }, new { @do = "scroll", y = 30 }, Click[0])).GetProperty("ok").GetBoolean().Should().BeTrue();
            Mouse.Steps.Should().Equal(new MouseStep(MouseStepKind.Move, 4, -2), new MouseStep(MouseStepKind.Scroll, 0, 30), new MouseStep(MouseStepKind.Press));

            // Another change leaves it; turned off in the middle of a drag, the button does not stay down.
            (await Allow(new { name = "renamed" }))["controlsMouse"]!.GetValue<bool>().Should().BeTrue();
            await Allow(new { name = "phone", controlsMouse = false });
            await refused.Should().ThrowAsync<HubException>();
            Mouse.Steps.Should().HaveCount(4).And.EndWith(new MouseStep(MouseStepKind.Release));
        }

        [Fact]
        public async Task WhatIsHeld_IsLetGo_WhenTheDeviceDisconnects()
        {
            var hub = await Connect(_server.PairDevice());
            await Allow(new { name = "phone", controlsMouse = true });
            await Send(hub, new { @do = "press", button = "right" });

            await hub.DisposeAsync();

            for (var i = 0; i < 100 && Mouse.Steps.Count < 2; i++)
            {
                await Task.Delay(50, Ct);
            }

            Mouse.Steps.Should().Equal(new MouseStep(MouseStepKind.Press, Button: MouseButton.Right), new MouseStep(MouseStepKind.Release, Button: MouseButton.Right));
        }

        [Fact]
        public async Task ThePanelsPreview_AndStepsThatAreNone_AreRefused_AndWindowsReasonIsTold()
        {
            await using (var viewer = await Connect(_server.Services.GetRequiredService<ClientAccess>().ViewerToken))
            {
                await viewer.Awaiting(h => Send(h, Click)).Should().ThrowAsync<HubException>().WithMessage("*only read*");
            }

            await using var hub = await Connect(_server.PairDevice());
            await Allow(new { name = "phone", controlsMouse = true });
            await hub.Awaiting(h => Send(h)).Should().ThrowAsync<HubException>();
            await hub.Awaiting(h => Send(h, new { @do = "jump" })).Should().ThrowAsync<HubException>();
            await hub.Awaiting(h => Send(h, new { @do = "press", button = "fourth" })).Should().ThrowAsync<HubException>();
            await hub.Awaiting(h => Send(h, [.. Enumerable.Repeat(Click[0], 65)])).Should().ThrowAsync<HubException>();
            Mouse.Steps.Should().BeEmpty();

            Mouse.Problem = new PlatformException("The PC is locked");
            var answer = await Send(hub, Click);
            (answer.GetProperty("ok").GetBoolean(), answer.GetProperty("error").GetString()).Should().Be((false, "The PC is locked"));
        }
    }
}
