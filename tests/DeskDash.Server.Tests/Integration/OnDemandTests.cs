using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Subscriptions;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>An expensive source (e.g. weather from the internet): counts how often it is read.</summary>
    public sealed class ExpensiveTestProvider : IDataProvider
    {
        private int _collections;

        public int Collections => Volatile.Read(ref _collections);

        public string Name => "expensive-test";

        public IReadOnlyList<DataKeyInfo> Keys { get; } =
            [new("test.expensive", DataValueType.Number, "Counts collections", Cost: DataCost.OnDemand)];

        public TimeSpan Interval => TimeSpan.FromMilliseconds(100);

        public void Collect(IDataStore store)
        {
            var n = Interlocked.Increment(ref _collections);
            store.Publish([new("test.expensive", JsonValue.Create(n))]);
        }
    }

    /// <summary>The fake server with <see cref="ExpensiveTestProvider"/> and a 1 s HTTP lease instead of 30 s.</summary>
    public sealed class OnDemandServerFactory : FakeServerFactory
    {
        public ExpensiveTestProvider Expensive { get; } = new();

        public DemandTracker Demand => Services.GetRequiredService<DemandTracker>();

        public IDataStore Store => Services.GetRequiredService<IDataStore>();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("Demand:HttpLeaseSeconds", "1");
            builder.ConfigureTestServices(services => services.AddSingleton<IDataProvider>(Expensive));
        }
    }

    /// <summary>
    /// Expensive sources run only while someone watches them. A new server per test, so leases and
    /// subscriptions from one test don't leak into another.
    /// </summary>
    public sealed class OnDemandTests : IAsyncDisposable
    {
        private readonly OnDemandServerFactory _server = new();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        [Fact]
        public async Task WithoutDemand_TheSourceIsNeverRead()
        {
            // Cheap sources run from the start...
            await _server.WaitForDataAsync("cpu.usage", v => v["cpu.usage"]?["v"] is not null);
            await Task.Delay(500, TestContext.Current.CancellationToken);

            // ...the expensive one doesn't.
            _server.Expensive.Collections.Should().Be(0);
            _server.Store.Get("test.expensive")!.Value.Should().BeNull();

            var catalog = JsonNode.Parse(await _server.CreateDeviceClient().GetStringAsync("/api/catalog", TestContext.Current.CancellationToken))!;
            var key = catalog["keys"]!.AsArray().Single(k => k!["key"]!.GetValue<string>() == "test.expensive")!;
            key["cost"]!.GetValue<string>().Should().Be("onDemand");
        }

        [Fact]
        public async Task HttpRequest_StartsTheSource_AndItStopsWhenTheLeaseRunsOut()
        {
            var values = await _server.WaitForDataAsync("test.expensive", v => v["test.expensive"]?["v"] is not null);
            values["test.expensive"]!["v"]!.GetValue<double>().Should().BeGreaterThan(0);

            // Nobody asks any more: after the 1 s lease the source stops and its value is marked stale.
            await WaitUntilAsync(() => _server.Store.Get("test.expensive")!.Stale, TimeSpan.FromSeconds(3));
            var stoppedAt = _server.Expensive.Collections;
            await Task.Delay(500, TestContext.Current.CancellationToken);
            _server.Expensive.Collections.Should().Be(stoppedAt);
        }

        [Fact]
        public async Task PollingKeepsTheSourceRunning()
        {
            using var client = _server.CreateDeviceClient();
            for (var i = 0; i < 15; i++) // 1.5 s of polling, longer than the 1 s lease
            {
                (await client.GetAsync("/api/data?keys=test.*", TestContext.Current.CancellationToken)).StatusCode.Should().Be(HttpStatusCode.OK);
                await Task.Delay(100, TestContext.Current.CancellationToken);
            }

            _server.Store.Get("test.expensive")!.Stale.Should().BeFalse();
            _server.Expensive.Collections.Should().BeGreaterThan(8, "it ran every 100 ms the whole time");
        }

        [Fact]
        public async Task SourceStartsAgainAfterStopping()
        {
            await _server.WaitForDataAsync("test.expensive", v => v["test.expensive"]?["v"] is not null);
            await WaitUntilAsync(() => _server.Store.Get("test.expensive")!.Stale, TimeSpan.FromSeconds(3));

            var values = await _server.WaitForDataAsync("test.expensive", v => v["test.expensive"]?["stale"] is null);

            values["test.expensive"]!["v"]!.GetValue<double>().Should().BeGreaterThan(1);
        }

        [Fact]
        public async Task Subscription_KeepsTheSourceRunningUntilTheClientLeaves()
        {
            _ = _server.Services; // start the server

            _server.Demand.Subscribe("phone", ["test.expensive"]);
            await WaitUntilAsync(() => _server.Expensive.Collections > 0, TimeSpan.FromSeconds(2));

            await Task.Delay(1500, TestContext.Current.CancellationToken); // longer than a lease: a subscription doesn't expire
            _server.Store.Get("test.expensive")!.Stale.Should().BeFalse();

            _server.Demand.RemoveClient("phone");
            await WaitUntilAsync(() => _server.Store.Get("test.expensive")!.Stale, TimeSpan.FromSeconds(2));
        }

        private static async Task WaitUntilAsync(Func<bool> condition, TimeSpan timeout)
        {
            var deadline = DateTime.UtcNow + timeout;
            while (!condition())
            {
                if (DateTime.UtcNow > deadline)
                {
                    throw new TimeoutException($"Condition not met within {timeout.TotalSeconds} s");
                }

                await Task.Delay(50, TestContext.Current.CancellationToken);
            }
        }
    }
}
