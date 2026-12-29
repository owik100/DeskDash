using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The sessions of AI programs through the whole server, on the fake platform: no program is started.</summary>
    public sealed class AgentSessionsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private FakeAgentSessionsSource Sessions => _server.Services.GetRequiredService<FakeAgentSessionsSource>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        [Fact]
        public async Task TheyAreRead_OnlyWhenSomeoneWatches_AndFollowTheirState()
        {
            var state = AgentState.Working;
            Sessions.Fixed = () => new AgentSessions([new("a1", "Add a login page", "webshop", state, null, DateTimeOffset.UtcNow)]);
            await Task.Delay(300, TestContext.Current.CancellationToken);
            Sessions.Requests.Should().Be(0, "nobody watches them");

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", ["ai.sessions"]);
            await _server.WaitForDataAsync("ai.*", v => v["ai.sessions"]?["v"]?["sessions"]?[0]?["state"]?.GetValue<string>() == "working");

            state = AgentState.Waiting;
            await _server.WaitForDataAsync("ai.*", v => v["ai.sessions"]!["v"]!["sessions"]![0]!["state"]!.GetValue<string>() == "waiting");
        }
    }
}
