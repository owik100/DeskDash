using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class AgentSessionsProviderTests
    {
        private static readonly DateTimeOffset Noon = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);

        private readonly ScriptedSessions _claude = new("claude");
        private readonly ScriptedSessions _other = new("other");
        private readonly DataStore _store = new(new ManualTimeProvider());

        private static AgentSession Session(string id, AgentState state, int since, AgentNeed? need = null) =>
            new(id, $"Name {id}", "folder", state, need, Noon.AddSeconds(since));

        private AgentSessionsProvider Provider(params IAgentSessionsSource[] sources)
        {
            var provider = new AgentSessionsProvider(sources, NullLogger<AgentSessionsProvider>.Instance);
            _store.Register(provider.Keys);
            return provider;
        }

        private string? Problem() => _store.Get("ai.sessions")!.Value!["problem"]?.GetValue<string>();

        private string[] Ids() => [.. _store.Get("ai.sessions")!.Value!["sessions"]!.AsArray().Select(s => s!["id"]!.GetValue<string>())];

        [Fact]
        public void TheOnesThatWait_ComeFirst_ThenTheOnesThatWork_EachTheNewestFirst()
        {
            _claude.Answer = () => new([Session("idle", AgentState.Idle, 90), Session("old", AgentState.Working, 10), Session("new", AgentState.Working, 20)]);
            _other.Answer = () => new([Session("waits", AgentState.Waiting, 5, AgentNeed.Permission)]);

            Provider(_claude, _other).Collect(_store);

            Ids().Should().Equal("waits", "new", "old", "idle");
            _store.Get("ai.sessions")!.Value!["sessions"]![0]!.ToJsonString().Should().Be(
                """{"id":"waits","app":"other","name":"Name waits","folder":"folder","state":"waiting","need":"permission","since":1800000005}""");
            Problem().Should().BeNull();
        }

        [Fact]
        public void AProgramThatIsNotHere_IsAProblemOnlyWhenNoOtherIs()
        {
            _claude.Answer = () => AgentSessions.Without(AgentProblem.NotInstalled);
            _other.Answer = () => new([]);

            var provider = Provider(_claude, _other);
            provider.Collect(_store);
            Problem().Should().BeNull();
            Ids().Should().BeEmpty();

            _other.Answer = () => AgentSessions.Without(AgentProblem.Outdated);
            provider.Collect(_store);
            Problem().Should().Be("outdated", "it is here, the other is not");
        }

        [Fact]
        public void AProgramWithoutAnAnswer_MakesTheOthersStale_OnlyWhenItHadSessions()
        {
            var provider = Provider(_claude, _other);
            _claude.Answer = () => new([Session("a", AgentState.Working, 0)]);
            _other.Answer = () => throw new AgentSessionsException("No answer");
            provider.Collect(_store);
            Ids().Should().Equal("a");
            Problem().Should().BeNull();
            _store.Get("ai.sessions")!.Stale.Should().BeFalse();

            _other.Answer = () => new([Session("b", AgentState.Idle, 0)]);
            provider.Collect(_store);
            _other.Answer = () => throw new AgentSessionsException("No answer");
            provider.Collect(_store);
            Ids().Should().Equal("a", "b");
            _store.Get("ai.sessions")!.Stale.Should().BeTrue();
        }

        [Fact]
        public void WithoutAnAnswer_TheLastSessionsStay_MarkedStale_UntilItIsBack()
        {
            var provider = Provider(_claude);
            _claude.Answer = () => throw new AgentSessionsException("No answer");
            provider.Collect(_store);
            Problem().Should().Be("noAnswer");
            _store.Get("ai.sessions")!.Stale.Should().BeTrue();

            _claude.Answer = () => new([Session("a", AgentState.Working, 0)]);
            provider.Collect(_store);
            _store.Get("ai.sessions")!.Stale.Should().BeFalse();

            _claude.Answer = () => throw new AgentSessionsException("No answer");
            provider.Collect(_store);
            provider.Collect(_store);
            Ids().Should().Equal("a");
            Problem().Should().BeNull();
            _store.Get("ai.sessions")!.Stale.Should().BeTrue();
        }

        [Fact]
        public void ItIsReadOnlyWhileSomeoneWatches()
        {
            Provider(_claude).Keys.Should().OnlyContain(k => k.Cost == DataCost.OnDemand);
        }

        private sealed class ScriptedSessions(string app) : IAgentSessionsSource
        {
            public string App => app;

            public Func<AgentSessions> Answer { get; set; } = () => new([]);

            public AgentSessions Read() => Answer();
        }
    }
}
