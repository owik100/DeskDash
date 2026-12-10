using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Api
{
    public sealed class ParentWatchTests
    {
        private CancellationToken Ct => TestContext.Current.CancellationToken;

        [Fact]
        public async Task AParentThatIsGone_StopsTheServer()
        {
            var lifetime = new Lifetime();
            using var watch = new ParentWatch(int.MaxValue - 7, lifetime, NullLogger<ParentWatch>.Instance);

            await watch.StartAsync(Ct);
            await watch.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(5), Ct);

            lifetime.Stopped.Should().BeTrue();
        }

        [Fact]
        public async Task AParentThatRuns_LeavesTheServerRunning()
        {
            var lifetime = new Lifetime();
            using var watch = new ParentWatch(Environment.ProcessId, lifetime, NullLogger<ParentWatch>.Instance);

            await watch.StartAsync(Ct);
            await Task.Delay(200, Ct);
            await watch.StopAsync(Ct);

            lifetime.Stopped.Should().BeFalse();
        }

        private sealed class Lifetime : IHostApplicationLifetime
        {
            public bool Stopped { get; private set; }

            public CancellationToken ApplicationStarted => CancellationToken.None;

            public CancellationToken ApplicationStopping => CancellationToken.None;

            public CancellationToken ApplicationStopped => CancellationToken.None;

            public void StopApplication() => Stopped = true;
        }
    }
}
