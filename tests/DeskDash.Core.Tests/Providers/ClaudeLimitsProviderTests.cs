using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class ClaudeLimitsProviderTests
    {
        private static readonly string[] AllKeys = ["claude.limits", "claude.5h.used", "claude.7d.used"];

        private readonly ScriptedLimits _source = new();
        private readonly ManualTimeProvider _time = new();
        private readonly ClaudeLimitsProvider _provider;
        private readonly DataStore _store;

        public ClaudeLimitsProviderTests()
        {
            _provider = new ClaudeLimitsProvider(_source, _time, NullLogger<ClaudeLimitsProvider>.Instance);
            _store = new DataStore(_time);
            _store.Register(_provider.Keys);
        }

        private double? Number(string key) => _store.Get(key)!.Value?.GetValue<double>();

        private bool[] Stale() => AllKeys.Select(key => _store.Get(key)!.Stale).ToArray();

        /// <summary>The provider's loop for this long; every look as the worker does it.</summary>
        private void Run(TimeSpan time)
        {
            for (var passed = TimeSpan.Zero; passed < time; passed += _provider.Interval)
            {
                _time.Advance(_provider.Interval);
                _provider.Collect(_store);
            }
        }

        private ClaudeLimits Limits(double five = 8, double seven = 25, double resetInMinutes = 130) =>
            new(new ClaudeWindow(five, _time.Now.AddMinutes(resetInMinutes)), new ClaudeWindow(seven, _time.Now.AddDays(5)));

        [Fact]
        public void Keys_AreTheLimitsTogether_AndEachInPercent_AllOnDemand()
        {
            _provider.Keys.Select(k => k.Key).Should().Equal(AllKeys);
            _provider.Keys.Should().OnlyContain(k => k.Cost == DataCost.OnDemand, "each reading starts a program: only while someone shows it");
            _provider.Keys[1].Unit.Should().Be("%");
        }

        [Fact]
        public void AReading_GivesBothLimits_AndTheirResets()
        {
            _source.Answer = () => Limits();
            var reset = _time.Now.AddMinutes(130).ToUnixTimeSeconds();

            _provider.Collect(_store);

            Number("claude.5h.used").Should().Be(8);
            Number("claude.7d.used").Should().Be(25);
            var limits = _store.Get("claude.limits")!.Value!;
            limits["fiveHour"]!["used"]!.GetValue<double>().Should().Be(8);
            limits["fiveHour"]!["resetsAt"]!.GetValue<long>().Should().Be(reset);
            limits["sevenDay"]!["used"]!.GetValue<double>().Should().Be(25);
            limits["problem"].Should().BeNull();
        }

        [Fact]
        public void ItIsAskedEvery5Minutes_AlsoWhenPagesComeAndGo()
        {
            _source.Answer = () => Limits();
            _provider.Collect(_store);

            Run(TimeSpan.FromMinutes(4.5));
            _store.MarkStale(AllKeys); // the worker, once nobody watches
            _provider.Collect(_store);

            _source.Asked.Should().Be(1);
            Stale().Should().AllBeEquivalentTo(false, "the last reading is young enough for whoever comes back");

            Run(TimeSpan.FromMinutes(1));
            _source.Asked.Should().Be(2);
        }

        [Fact]
        public void ALimitThatStartsAgain_IsNotKnown_AndIsReadSoon()
        {
            _source.Answer = () => Limits(five: 90, resetInMinutes: 2);
            _provider.Collect(_store);
            _source.Answer = () => Limits(five: 1);

            Run(TimeSpan.FromMinutes(1.75));
            _source.Asked.Should().Be(1);
            Number("claude.5h.used").Should().Be(90);

            Run(TimeSpan.FromMinutes(0.25));
            _source.Asked.Should().Be(2);
            Number("claude.5h.used").Should().Be(1);
        }

        [Fact]
        public void AnAnswerWithAPassedReset_IsNotAskedAgainAtOnce()
        {
            _source.Answer = () => Limits(five: 90, resetInMinutes: -1);
            _provider.Collect(_store);

            Number("claude.5h.used").Should().BeNull("90% was before the reset");
            _store.Get("claude.limits")!.Value!["fiveHour"].Should().NotBeNull("the plan still has that limit");
            Number("claude.7d.used").Should().Be(25);

            Run(TimeSpan.FromSeconds(45));
            _source.Asked.Should().Be(1);
            Run(TimeSpan.FromSeconds(15));
            _source.Asked.Should().Be(2);
        }

        [Fact]
        public void WithoutAnAnswer_TheLastReadingStays_Stale_AndIsTriedLessAndLessOften()
        {
            _source.Answer = () => Limits(resetInMinutes: 20);
            _provider.Collect(_store);
            _source.Answer = () => throw new ClaudeLimitsException("No network.");

            Run(TimeSpan.FromMinutes(5));
            _source.Asked.Should().Be(2);
            Number("claude.5h.used").Should().Be(8);
            Stale().Should().AllBeEquivalentTo(true);

            Run(TimeSpan.FromMinutes(1));
            _source.Asked.Should().Be(3);
            Run(TimeSpan.FromMinutes(1.75));
            _source.Asked.Should().Be(3);
            Run(TimeSpan.FromMinutes(0.25));
            _source.Asked.Should().Be(4);

            Run(TimeSpan.FromMinutes(13));
            Number("claude.5h.used").Should().BeNull("that limit has started again since");
            Number("claude.7d.used").Should().Be(25);
            Stale().Should().AllBeEquivalentTo(true);

            _source.Answer = () => Limits(five: 3);
            Run(ClaudeLimitsProvider.LastRetry);
            Number("claude.5h.used").Should().Be(3);
            Stale().Should().AllBeEquivalentTo(false);
        }

        [Fact]
        public void NoAnswerFromTheStart_IsSaid_WithoutValues()
        {
            _source.Answer = () => throw new InvalidOperationException("a mistake of ours");

            _provider.Invoking(p => p.Collect(_store)).Should().NotThrow();

            Number("claude.5h.used").Should().BeNull();
            _store.Get("claude.limits")!.Value!["problem"]!.GetValue<string>().Should().Be("noAnswer");
        }

        [Theory]
        [InlineData(ClaudeProblem.NotInstalled, "notInstalled")]
        [InlineData(ClaudeProblem.NoPlan, "noPlan")]
        public void WhatHasToBeSetUp_IsSaid_AndLookedAtAgainEveryMinute(ClaudeProblem problem, string said)
        {
            _source.Answer = () => ClaudeLimits.Without(problem);
            _provider.Collect(_store);

            _store.Get("claude.limits")!.Value!["problem"]!.GetValue<string>().Should().Be(said);
            Number("claude.5h.used").Should().BeNull();
            Stale().Should().AllBeEquivalentTo(false);

            _source.Answer = () => Limits();
            Run(TimeSpan.FromMinutes(1));
            _store.Get("claude.limits")!.Value!["problem"].Should().BeNull();
            Number("claude.5h.used").Should().Be(8);
        }

        [Fact]
        public void APlanWithoutThe5HourLimit_ShowsOnlyTheOtherOne()
        {
            _source.Answer = () => Limits() with { FiveHour = null };

            _provider.Collect(_store);

            _store.Get("claude.limits")!.Value!["fiveHour"].Should().BeNull();
            Number("claude.5h.used").Should().BeNull();
            Number("claude.7d.used").Should().Be(25);
        }

        [Fact]
        public void AClockSetBack_DoesNotStopTheReading()
        {
            _source.Answer = () => Limits();
            _provider.Collect(_store);

            _time.Advance(TimeSpan.FromHours(-3));
            _provider.Collect(_store);

            _source.Asked.Should().Be(2);
        }

        private sealed class ScriptedLimits : IClaudeLimitsSource
        {
            public Func<ClaudeLimits> Answer { get; set; } = () => ClaudeLimits.Without(ClaudeProblem.NotInstalled);

            public int Asked { get; private set; }

            public ClaudeLimits Read()
            {
                Asked++;
                return Answer();
            }
        }
    }
}
