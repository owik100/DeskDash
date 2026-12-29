using DeskDash.Core.Agents;
using DeskDash.Core.Data;
using DeskDash.Core.Subscriptions;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>The questions that are looked for; those a program brings itself are in the server's AgentAsksApiTests.</summary>
    public class AgentAsksTests
    {
        private static readonly AgentAsk Drink = new("one", "codex", "s", "web", DateTimeOffset.UnixEpoch, [new("Tea?", null, false, [new("Yes", null), new("No", null)])]);

        private readonly Source _source = new();

        private AgentAsks Asks() => new(() => new DataStore(new ManualTimeProvider()), new DemandTracker(new ManualTimeProvider()), new ManualTimeProvider(), [_source]);

        [Fact]
        public void AreListed_AndTheirAnswersGoToTheirProgram()
        {
            var asks = Asks();

            asks.Pending.Should().Equal(Drink);
            asks.Answer("one", [["No"]]).Should().Be(AgentAnswerResult.Taken);
            _source.Answers.Should().Equal("one: No");
        }

        [Fact]
        public void AnAnswerThatDoesNotFit_OrToAnotherQuestion_DoesNotReachIt()
        {
            var asks = Asks();

            asks.Answer("one", null).Should().Be(AgentAnswerResult.Wrong);
            asks.Answer("one", [["Maybe"]]).Should().Be(AgentAnswerResult.Wrong);
            asks.Answer("one", [["Yes", "No"]]).Should().Be(AgentAnswerResult.Wrong);
            asks.Answer("one", [["Yes"], ["Yes"]]).Should().Be(AgentAnswerResult.Wrong);
            asks.Answer("two", [["Yes"]]).Should().Be(AgentAnswerResult.Gone);
            _source.Answers.Should().BeEmpty();
        }

        private sealed class Source : IAgentAskSource
        {
            public List<string> Answers { get; } = [];

            public IReadOnlyList<AgentAsk> Look() => [Drink];

            public AgentAnswerResult Answer(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>> answers)
            {
                Answers.Add($"{ask.Id}: {string.Join('+', answers.SelectMany(a => a))}");
                return AgentAnswerResult.Taken;
            }
        }
    }
}
