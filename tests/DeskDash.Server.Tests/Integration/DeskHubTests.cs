using System.Text.Json;
using System.Threading.Channels;
using DeskDash.Core.Subscriptions;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The SignalR hub /hubs/desk with a real SignalR client, on the fake platform. A new server per test.</summary>
    public sealed class DeskHubTests : IAsyncLifetime
    {
        private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

        private readonly FakeServerFactory _server = new();
        private readonly Channel<JsonElement> _data = Channel.CreateUnbounded<JsonElement>();
        private HubConnection _hub = null!;

        private CancellationToken Ct => TestContext.Current.CancellationToken;

        public async ValueTask InitializeAsync()
        {
            _hub = new HubConnectionBuilder()
                .WithUrl(new Uri(_server.Server.BaseAddress, "hubs/desk"), options =>
                {
                    // The in-memory test server has no real sockets.
                    options.HttpMessageHandlerFactory = _ => _server.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                })
                .Build();
            _hub.On<JsonElement>("Data", message => _data.Writer.TryWrite(message));
            await _hub.StartAsync(Ct);
        }

        public async ValueTask DisposeAsync()
        {
            await _hub.DisposeAsync();
            await _server.DisposeAsync();
        }

        [Fact]
        public async Task Subscribe_SendsTheLastMinuteOfNumbers_AfterTheirValues()
        {
            var history = Channel.CreateUnbounded<JsonElement>();
            _hub.On<JsonElement>("History", message => history.Writer.TryWrite(message));
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["v"] is not null);
            var store = _server.Services.GetRequiredService<Core.Data.IDataStore>();
            var kept = _server.Services.GetRequiredService<Core.Data.DataHistory>();
            var now = DateTimeOffset.UtcNow;
            kept.Sample(store, now.AddSeconds(-3));
            kept.Sample(store, now.AddSeconds(-1));
            await HelloAsync();

            await _hub.InvokeAsync("Subscribe", new[] { "cpu.usage", "audio.muted" }, Ct);

            await NextDataAsync();
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            timeout.CancelAfter(Wait);
            var message = await history.Reader.ReadAsync(timeout.Token);
            var keys = message.GetProperty("keys");
            keys.EnumerateObject().Select(p => p.Name).Should().Equal(["cpu.usage"], "only numbers have a history");
            var cpu = keys.GetProperty("cpu.usage");
            cpu.GetProperty("from").GetInt64().Should().BeLessThanOrEqualTo(now.AddSeconds(-3).ToUnixTimeSeconds());
            cpu.GetProperty("v").EnumerateArray().Should().Contain(v => v.ValueKind == JsonValueKind.Number);
        }

        [Fact]
        public async Task AStateChange_TellsTheClientsThatTheCatalogChanged()
        {
            var changed = Channel.CreateUnbounded<bool>();
            _hub.On("CatalogChanged", () => changed.Writer.TryWrite(true));
            await HelloAsync();

            _server.Capabilities.Set(
                Core.Platform.PlatformFeature.CpuTemperature,
                Core.Platform.CapabilityStatus.NeedsSetup("Start the sensors app", ["Start it", "Turn on its web server"]));

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            timeout.CancelAfter(Wait);
            (await changed.Reader.ReadAsync(timeout.Token)).Should().BeTrue();
        }

        [Fact]
        public async Task Hello_AnswersWithTheProtocolAndServerVersion()
        {
            var welcome = await HelloAsync();

            welcome.GetProperty("protocol").GetInt32().Should().Be(DeskProtocol.Version);
            welcome.GetProperty("server").GetString().Should().NotBeNullOrWhiteSpace();
        }

        [Fact]
        public async Task Hello_FromAnAppNewerThanTheServer_IsRefused_AndSaysToUpdateThePc()
        {
            var newer = DeskProtocol.Version + 1;
            var hello = () => _hub.InvokeAsync<JsonElement>("Hello", new { protocol = newer, device = "future-phone", token = _server.PairDevice() }, Ct);

            (await hello.Should().ThrowAsync<HubException>()).Which.Message.Should()
                .Contain($"protocol {newer}").And.Contain("Update DeskDash on the PC");
        }

        [Fact]
        public async Task Hello_FromAnAppOlderThanTheServerTakes_IsRefused_AndSaysToUpdateTheApp()
        {
            var older = DeskProtocol.MinVersion - 1;
            var hello = () => _hub.InvokeAsync<JsonElement>("Hello", new { protocol = older, device = "old-phone", token = _server.PairDevice() }, Ct);

            (await hello.Should().ThrowAsync<HubException>()).Which.Message.Should()
                .Contain($"protocol {older}").And.Contain("Update the app");
        }

        [Fact]
        public void TheProtocolRange_IsNotEmpty()
        {
            DeskProtocol.MinVersion.Should().BeGreaterThan(0).And.BeLessThanOrEqualTo(DeskProtocol.Version);
        }

        [Fact]
        public async Task WithoutHello_NothingElseWorks()
        {
            var subscribe = () => _hub.InvokeAsync("Subscribe", new[] { "cpu.usage" }, Ct);
            var action = () => _hub.InvokeAsync<JsonElement>("Action", "audio.toggleMute", null, Ct);

            (await subscribe.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain("Hello");
            await action.Should().ThrowAsync<HubException>();
        }

        [Fact]
        public async Task Subscribe_SendsTheCurrentValuesOfThoseKeysAtOnce()
        {
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["v"] is not null);
            await HelloAsync();

            await _hub.InvokeAsync("Subscribe", new[] { "cpu.usage", "audio.*" }, Ct);

            var values = (await NextDataAsync()).GetProperty("values");
            values.EnumerateObject().Select(p => p.Name).Should().BeEquivalentTo(
                "cpu.usage", "audio.volume", "audio.muted", "audio.device", "audio.devices");
            values.GetProperty("cpu.usage").GetProperty("v").GetDouble().Should().BeInRange(0, 100);
            values.GetProperty("audio.volume").GetProperty("v").GetDouble().Should().Be(_server.Audio.GetVolume()!.Level);
        }

        [Fact]
        public async Task Changes_OnlyTheSubscribedKeys()
        {
            await _server.WaitForDataAsync("audio.volume", v => v["audio.volume"]?["v"] is not null);
            await HelloAsync();
            await _hub.InvokeAsync("Subscribe", new[] { "audio.volume" }, Ct);
            await NextDataAsync(); // the current state

            var result = await _hub.InvokeAsync<JsonElement>("Action", "audio.setVolume", new { value = 33 }, Ct);
            result.GetProperty("ok").GetBoolean().Should().BeTrue();

            // A value read just before subscribing can come once more after the state: repeats are harmless.
            JsonElement change;
            do
            {
                change = await NextDataAsync();
                change.GetProperty("values").EnumerateObject().Select(p => p.Name).Should().Equal("audio.volume");
            }
            while (change.GetProperty("values").GetProperty("audio.volume").GetProperty("v").GetDouble() != 33);

            change.GetProperty("ts").GetInt64().Should().BeCloseTo(DateTimeOffset.UtcNow.ToUnixTimeSeconds(), 5);

            // cpu.usage changes every second on the fake platform, but nobody here subscribed to it.
            await Task.Delay(1500, Ct);
            AllPending().SelectMany(m => m.GetProperty("values").EnumerateObject().Select(p => p.Name))
                .Should().NotContain("cpu.usage");
        }

        [Fact]
        public async Task Unsubscribe_StopsTheChanges()
        {
            await HelloAsync();
            await _hub.InvokeAsync("Subscribe", new[] { "cpu.*" }, Ct);
            await NextDataAsync(); // the current state
            await NextDataAsync(); // a change: the fake CPU usage moves every second

            await _hub.InvokeAsync("Unsubscribe", new[] { "cpu.*" }, Ct);
            await Task.Delay(300, Ct); // a batch already on its way may still arrive
            AllPending();

            await Task.Delay(1500, Ct);
            AllPending().Should().BeEmpty();
        }

        [Fact]
        public async Task Action_ReturnsItsResult()
        {
            await HelloAsync();

            var unknown = await _hub.InvokeAsync<JsonElement>("Action", "nope.nothing", null, Ct);
            var invalid = await _hub.InvokeAsync<JsonElement>("Action", "audio.setVolume", new { value = 150 }, Ct);
            var noValue = await _hub.InvokeAsync<JsonElement>("Action", "audio.toggleMute", null, Ct);

            unknown.GetProperty("ok").GetBoolean().Should().BeFalse();
            unknown.GetProperty("code").GetString().Should().Be("unknownAction");
            invalid.GetProperty("code").GetString().Should().Be("invalidArguments");
            noValue.GetProperty("ok").GetBoolean().Should().BeTrue();
            noValue.TryGetProperty("error", out _).Should().BeFalse("empty fields are left out");
        }

        [Fact]
        public async Task InvalidPattern_IsRefused()
        {
            await HelloAsync();

            var subscribe = () => _hub.InvokeAsync("Subscribe", new[] { "CPU Usage" }, Ct);

            (await subscribe.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain("CPU Usage");
        }

        [Fact]
        public async Task Disconnecting_EndsTheSubscriptions()
        {
            var demand = _server.Services.GetRequiredService<DemandTracker>();
            await HelloAsync();
            await _hub.InvokeAsync("Subscribe", new[] { "cpu.usage" }, Ct);
            demand.AllSubscriptions().Should().ContainSingle().Which.Value.Should().Equal("cpu.usage");

            await _hub.StopAsync(Ct);

            var deadline = DateTime.UtcNow + Wait;
            while (demand.AllSubscriptions().Count > 0 && DateTime.UtcNow < deadline)
            {
                await Task.Delay(50, Ct);
            }

            demand.AllSubscriptions().Should().BeEmpty();
        }

        private Task<JsonElement> HelloAsync() =>
            _hub.InvokeAsync<JsonElement>("Hello", new { protocol = DeskProtocol.Version, device = "test-phone", token = _server.PairDevice() }, Ct);

        private async Task<JsonElement> NextDataAsync()
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            timeout.CancelAfter(Wait);
            return await _data.Reader.ReadAsync(timeout.Token);
        }

        /// <summary>Takes every message received so far.</summary>
        private List<JsonElement> AllPending()
        {
            var messages = new List<JsonElement>();
            while (_data.Reader.TryRead(out var message))
            {
                messages.Add(message);
            }

            return messages;
        }
    }
}
