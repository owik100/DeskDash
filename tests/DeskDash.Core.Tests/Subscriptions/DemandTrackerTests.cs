using DeskDash.Core.Subscriptions;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Subscriptions
{
    public class DemandTrackerTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly DemandTracker _demand;
        private int _changed;

        public DemandTrackerTests()
        {
            _demand = new DemandTracker(_time);
            _demand.Changed += () => _changed++;
        }

        [Fact]
        public void NothingIsDemandedAtStart()
        {
            _demand.IsDemanded(["cpu.usage", "weather.temp"]).Should().BeFalse();
            _demand.ActivePatterns().Should().BeEmpty();
            _demand.LeaseDuration.Should().Be(TimeSpan.FromSeconds(30));
        }

        // ---------- subscriptions ----------

        [Fact]
        public void Subscription_DemandsMatchingKeysOnly()
        {
            _demand.Subscribe("phone", ["weather.*", "cpu.usage"]);

            _demand.IsDemanded(["weather.temp"]).Should().BeTrue();
            _demand.IsDemanded(["weather.city.name"]).Should().BeTrue();
            _demand.IsDemanded(["cpu.usage"]).Should().BeTrue();
            _demand.IsDemanded(["cpu.temp", "weatherx.temp"]).Should().BeFalse();
        }

        [Fact]
        public void Star_DemandsEverything()
        {
            _demand.Subscribe("phone", ["*"]);

            _demand.IsDemanded(["anything.at.all"]).Should().BeTrue();
        }

        [Fact]
        public void Unsubscribe_EndsDemand()
        {
            _demand.Subscribe("phone", ["weather.*", "cpu.usage"]);

            _demand.Unsubscribe("phone", ["weather.*"]);

            _demand.IsDemanded(["weather.temp"]).Should().BeFalse();
            _demand.GetSubscriptions("phone").Should().Equal("cpu.usage");
        }

        [Fact]
        public void TwoClientsOnTheSamePattern_DemandLastsUntilBothLeave()
        {
            _demand.Subscribe("phone", ["weather.*"]);
            _demand.Subscribe("tablet", ["weather.*"]);

            _demand.Unsubscribe("phone", ["weather.*"]);
            _demand.IsDemanded(["weather.temp"]).Should().BeTrue();

            _demand.RemoveClient("tablet");
            _demand.IsDemanded(["weather.temp"]).Should().BeFalse();
        }

        [Fact]
        public void RemoveClient_DropsAllItsSubscriptions()
        {
            _demand.Subscribe("phone", ["weather.*", "obs.*"]);

            _demand.RemoveClient("phone");

            _demand.ActivePatterns().Should().BeEmpty();
            _demand.GetSubscriptions("phone").Should().BeEmpty();
        }

        [Fact]
        public void AllSubscriptions_IsACopyOfEveryClient()
        {
            _demand.Subscribe("phone", ["cpu.usage", "audio.*"]);
            _demand.Subscribe("tablet", ["weather.*"]);
            _demand.Lease(["gpu.*"]); // leases belong to no client

            var all = _demand.AllSubscriptions();
            _demand.RemoveClient("phone");

            all.Should().HaveCount(2);
            all["phone"].Should().BeEquivalentTo("cpu.usage", "audio.*");
            all["tablet"].Should().Equal("weather.*");
            _demand.AllSubscriptions().Keys.Should().Equal("tablet");
        }

        [Fact]
        public void UnknownClientOrPattern_IsIgnored()
        {
            _demand.Unsubscribe("nobody", ["cpu.usage"]);
            _demand.RemoveClient("nobody");
            _demand.Subscribe("phone", ["cpu.usage"]);
            _demand.Unsubscribe("phone", ["weather.*"]);

            _demand.GetSubscriptions("phone").Should().Equal("cpu.usage");
        }

        [Theory]
        [InlineData("CPU.usage")]
        [InlineData("audio*")]
        [InlineData("")]
        public void InvalidPattern_Throws(string pattern)
        {
            var subscribe = () => _demand.Subscribe("phone", [pattern]);
            var lease = () => _demand.Lease([pattern]);

            subscribe.Should().Throw<ArgumentException>();
            lease.Should().Throw<ArgumentException>();
            _demand.ActivePatterns().Should().BeEmpty();
        }

        // ---------- HTTP leases ----------

        [Fact]
        public void Lease_LastsThirtySeconds()
        {
            _demand.Lease(["weather.*"]);

            _time.Advance(TimeSpan.FromSeconds(29.9));
            _demand.IsDemanded(["weather.temp"]).Should().BeTrue();

            _time.Advance(TimeSpan.FromSeconds(0.1));
            _demand.IsDemanded(["weather.temp"]).Should().BeFalse();
            _demand.ActivePatterns().Should().BeEmpty();
        }

        [Fact]
        public void AnotherRequest_ExtendsTheLease()
        {
            _demand.Lease(["weather.*"]);
            _time.Advance(TimeSpan.FromSeconds(20));

            _demand.Lease(["weather.*"]);
            _time.Advance(TimeSpan.FromSeconds(20));

            _demand.IsDemanded(["weather.temp"]).Should().BeTrue();
        }

        [Fact]
        public void LeaseDuration_CanBeConfigured()
        {
            var demand = new DemandTracker(_time, TimeSpan.FromSeconds(2));
            demand.Lease(["weather.*"]);

            _time.Advance(TimeSpan.FromSeconds(2));

            demand.IsDemanded(["weather.temp"]).Should().BeFalse();
        }

        [Fact]
        public void LeaseDuration_CanChangeWhileRunning_AndCountsFromTheNextRequest()
        {
            _demand.Lease(["weather.*"]);
            _demand.LeaseDuration = TimeSpan.FromSeconds(5);
            _demand.Lease(["obs.*"]);

            _time.Advance(TimeSpan.FromSeconds(5));

            _demand.IsDemanded(["obs.scene"]).Should().BeFalse();
            _demand.IsDemanded(["weather.temp"]).Should().BeTrue("the earlier lease keeps its 30 s");
            var zero = () => _demand.LeaseDuration = TimeSpan.Zero;
            zero.Should().Throw<ArgumentOutOfRangeException>();
        }

        [Fact]
        public void LeaseAndSubscription_AreIndependent()
        {
            _demand.Lease(["weather.*"]);
            _demand.Subscribe("phone", ["weather.*"]);

            _time.Advance(TimeSpan.FromMinutes(5));
            _demand.IsDemanded(["weather.temp"]).Should().BeTrue("the subscription is still there");

            _demand.RemoveClient("phone");
            _demand.IsDemanded(["weather.temp"]).Should().BeFalse();
        }

        // ---------- Changed ----------

        [Fact]
        public void Changed_IsRaisedWhenNewDemandAppears()
        {
            _demand.Subscribe("phone", ["weather.*"]);
            _changed.Should().Be(1);

            _demand.Lease(["obs.*"]);
            _changed.Should().Be(2);
        }

        [Fact]
        public void Changed_IsNotRaisedForDemandThatAlreadyExists()
        {
            _demand.Subscribe("phone", ["weather.*"]);
            _demand.Subscribe("phone", ["weather.*"]);
            _demand.Subscribe("tablet", ["weather.*"]);
            _demand.Lease(["weather.*"]);
            _demand.Lease(["weather.*"]);

            _changed.Should().Be(1);
        }

        [Fact]
        public void Changed_IsRaisedAgainAfterALeaseExpired()
        {
            _demand.Lease(["weather.*"]);
            _time.Advance(TimeSpan.FromSeconds(31));

            _demand.Lease(["weather.*"]);

            _changed.Should().Be(2);
        }

        [Fact]
        public void Changed_IsNotRaisedWhenDemandEnds()
        {
            _demand.Subscribe("phone", ["weather.*"]);

            _demand.Unsubscribe("phone", ["weather.*"]);
            _demand.RemoveClient("phone");

            _changed.Should().Be(1);
        }

        [Fact]
        public async Task IsSafeFromSeveralThreads()
        {
            var tasks = Enumerable.Range(0, 8).Select(i => Task.Run(() =>
            {
                for (var n = 0; n < 500; n++)
                {
                    _demand.Subscribe($"c{i}", [$"k{n % 10}.*"]);
                    _demand.Lease([$"l{n % 7}.x"]);
                    _demand.IsDemanded([$"k{n % 10}.a"]);
                    _demand.Unsubscribe($"c{i}", [$"k{n % 10}.*"]);
                }

                _demand.RemoveClient($"c{i}");
            }, TestContext.Current.CancellationToken));

            await Task.WhenAll(tasks);

            _demand.ActivePatterns().Should().OnlyContain(p => p.StartsWith('l'));
        }
    }
}
