using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The limits of the Claude, Codex and OpenCode plans through the whole server, on the fake platform: no program is started.</summary>
    public sealed class PlanLimitsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private FakeClaudeLimitsSource Claude => _server.Services.GetRequiredService<FakeClaudeLimitsSource>();

        private FakeCodexLimitsSource Codex => _server.Services.GetRequiredService<FakeCodexLimitsSource>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        [Fact]
        public async Task TheyAreRead_OnlyWhenSomeoneWatches()
        {
            var reset = DateTimeOffset.UtcNow.AddHours(2);
            Claude.Fixed = () => new PlanLimits(new LimitWindow(LimitWindow.FiveHours, 8, reset), new LimitWindow(LimitWindow.SevenDays, 25, reset.AddDays(3)));
            await Task.Delay(300, TestContext.Current.CancellationToken);
            Claude.Requests.Should().Be(0, "nobody watches them");

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", ["claude.limits"]);

            var values = await _server.WaitForDataAsync("claude.*", v => v["claude.limits"]?["v"] is not null);
            values["claude.limits"]!["v"]!["windows"]![0]!["used"]!.GetValue<double>().Should().Be(8);
            values["claude.limits"]!["v"]!["windows"]![0]!["resetsAt"]!.GetValue<long>().Should().Be(reset.ToUnixTimeSeconds());
            values["claude.7d.used"]!["v"]!.GetValue<double>().Should().Be(25);
            Claude.Requests.Should().Be(1);
            Codex.Requests.Should().Be(0, "each service is asked only for its own");

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", ["codex.limits"]);
            values = await _server.WaitForDataAsync("codex.*", v => v["codex.limits"]?["v"] is not null);
            values["codex.limits"]!["v"]!["windows"]!.AsArray().Should().HaveCount(2);
            Codex.Requests.Should().Be(1);

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", ["opencode.limits"]);
            values = await _server.WaitForDataAsync("opencode.*", v => v["opencode.limits"]?["v"] is not null);
            values["opencode.limits"]!["v"]!["windows"]!.AsArray().Should().HaveCount(3);
        }
    }
}
