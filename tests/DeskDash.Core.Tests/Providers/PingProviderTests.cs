using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class PingProviderTests
    {
        private readonly ScriptedPing _source = new();
        private readonly ManualTimeProvider _time = new();

        private (PingProvider Provider, DataStore Store) Create(string host = "1.1.1.1")
        {
            var provider = new PingProvider(_source, _time, host);
            var store = new DataStore(_time);
            store.Register(provider.Keys);
            return (provider, store);
        }

        private static double? Number(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<double>();

        private static string? Text(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<string>();

        private void Tick(PingProvider provider, IDataStore store, double? reply, int seconds = 1)
        {
            _time.Advance(TimeSpan.FromSeconds(seconds));
            _source.Replies.Enqueue(reply);
            provider.Collect(store);
        }

        [Fact]
        public void Keys_AreTheTimeInMs_TheLossInPercent_AndTheHost_AllOnDemand()
        {
            var keys = Create().Provider.Keys;

            keys.Select(k => k.Key).Should().Equal("net.ping.time", "net.ping.loss", "net.ping.host");
            keys[0].Unit.Should().Be("ms");
            keys[0].Precision.Should().Be(0);
            keys[1].Unit.Should().Be("%");
            keys[2].Type.Should().Be(DataValueType.String);
            keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Network);
            keys.Should().OnlyContain(k => k.Cost == DataCost.OnDemand, "it sends packets out: only while someone shows it");
        }

        [Fact]
        public void A_Reply_GivesItsTime_NoLoss_AndTheHost()
        {
            var (provider, store) = Create();

            Tick(provider, store, 23);

            Number(store, "net.ping.time").Should().Be(23);
            Number(store, "net.ping.loss").Should().Be(0);
            Text(store, "net.ping.host").Should().Be("1.1.1.1");
            _source.Sent.Should().Equal(("1.1.1.1", PingProvider.Timeout));
        }

        [Fact]
        public void No_Reply_LeavesTheTimeEmpty_AndCountsAsLost()
        {
            var (provider, store) = Create();

            Tick(provider, store, 20);
            Tick(provider, store, null);
            Tick(provider, store, 22);
            Tick(provider, store, null);

            Number(store, "net.ping.time").Should().BeNull();
            Number(store, "net.ping.loss").Should().Be(Math.Round(2 * 100.0 / PingProvider.Window), "2 of the last minute");
        }

        [Fact]
        public void A_Failing_Source_CountsAsLost_InsteadOfStoppingTheProvider()
        {
            var (provider, store) = Create();
            _source.Throw = true;

            Tick(provider, store, 20);

            Number(store, "net.ping.time").Should().BeNull();
            Number(store, "net.ping.loss").Should().Be(Math.Round(100.0 / PingProvider.Window));
        }

        [Fact]
        public void Right_After_A_Start_One_Lost_Ping_IsOneOfAMinute_NotAll()
        {
            var (provider, store) = Create();

            Tick(provider, store, null);

            Number(store, "net.ping.loss").Should().Be(2, "one of 60, not 100% of one: the gauge would turn red for nothing");
        }

        [Fact]
        public void Loss_CountsTheLastMinute_OfAttempts()
        {
            var (provider, store) = Create();

            Tick(provider, store, null);
            for (var i = 0; i < PingProvider.Window - 1; i++)
            {
                Tick(provider, store, 20);
            }

            Number(store, "net.ping.loss").Should().Be(Math.Round(100.0 / PingProvider.Window), "one of 60, in whole percent");

            Tick(provider, store, 20);
            Number(store, "net.ping.loss").Should().Be(0, "the lost one is older than the last minute now");
        }

        [Fact]
        public void After_A_Gap_OrAnotherHost_TheLossStartsAgain()
        {
            var (provider, store) = Create();
            Tick(provider, store, null);

            Tick(provider, store, 20, seconds: 30);
            Number(store, "net.ping.loss").Should().Be(0, "nobody watched for a while: the old attempts don't count");

            Tick(provider, store, null);
            provider.SetHost("192.168.0.1");
            Tick(provider, store, 2);

            Number(store, "net.ping.loss").Should().Be(0);
            Text(store, "net.ping.host").Should().Be("192.168.0.1");
            _source.Sent.Last().Host.Should().Be("192.168.0.1");
        }

        [Fact]
        public void No_Host_SendsNothing_AndLeavesEverythingEmpty()
        {
            var (provider, store) = Create(host: " ");

            Tick(provider, store, 20);

            _source.Sent.Should().BeEmpty();
            Number(store, "net.ping.time").Should().BeNull();
            Number(store, "net.ping.loss").Should().BeNull();
            Text(store, "net.ping.host").Should().BeNull();
            provider.Host.Should().BeEmpty();
        }

        private sealed class ScriptedPing : IPingSource
        {
            public Queue<double?> Replies { get; } = new();

            public List<(string Host, TimeSpan Timeout)> Sent { get; } = [];

            public bool Throw { get; set; }

            public double? Send(string host, TimeSpan timeout)
            {
                Sent.Add((host, timeout));
                if (Throw)
                {
                    throw new InvalidOperationException("no network stack");
                }

                return Replies.Count > 0 ? Replies.Dequeue() : null;
            }
        }
    }
}
