using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The Claude limits through the whole server, on the fake platform: Claude Code is not started.</summary>
    public sealed class ClaudeLimitsApiTests : IAsyncDisposable
    {
        private readonly FakeServerFactory _server = new();

        private FakeClaudeLimitsSource Claude => _server.Services.GetRequiredService<FakeClaudeLimitsSource>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        [Fact]
        public async Task TheyAreRead_OnlyWhenSomeoneWatches()
        {
            var reset = DateTimeOffset.UtcNow.AddHours(2);
            Claude.Fixed = () => new ClaudeLimits(new ClaudeWindow(8, reset), new ClaudeWindow(25, reset.AddDays(3)));
            await Task.Delay(300, TestContext.Current.CancellationToken);
            Claude.Requests.Should().Be(0, "nobody watches them");

            _server.Services.GetRequiredService<DemandTracker>().Subscribe("phone", ["claude.limits"]);

            var values = await _server.WaitForDataAsync("claude.*", v => v["claude.limits"]?["v"] is not null);
            values["claude.limits"]!["v"]!["fiveHour"]!["used"]!.GetValue<double>().Should().Be(8);
            values["claude.limits"]!["v"]!["fiveHour"]!["resetsAt"]!.GetValue<long>().Should().Be(reset.ToUnixTimeSeconds());
            values["claude.7d.used"]!["v"]!.GetValue<double>().Should().Be(25);
            Claude.Requests.Should().Be(1);
        }
    }
}
