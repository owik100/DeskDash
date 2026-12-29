using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Core.Data;
using DeskDash.Core.Providers;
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

        [Fact]
        public async Task OneNeverSeenWaiting_WasAnsweredOnTheComputerAtOnce()
        {
            var time = new ManualTimeProvider();
            var store = new DataStore(time);
            store.Register([new DataKeyInfo(AgentSessionsProvider.Key, DataValueType.Object, "Sessions")]);
            void Now(string session, string state) => store.Publish(new Dictionary<string, JsonNode?>
            {
                [AgentSessionsProvider.Key] = new JsonObject { ["sessions"] = new JsonArray(new JsonObject { ["id"] = session, ["state"] = state }) },
            });
            var asks = new AgentAsks(() => store, new DemandTracker(time), time, []);
            Now("s", "working");
            var held = asks.AskAsync("claude", "s", null, Drink.Questions, TestContext.Current.CancellationToken);
            var unlisted = asks.AskAsync("claude", "other", null, Drink.Questions, TestContext.Current.CancellationToken);
            await Task.Delay(1300, TestContext.Current.CancellationToken);
            held.IsCompleted.Should().BeFalse("it may say so a little later");

            time.Advance(AgentAsks.SeenWithin + TimeSpan.FromSeconds(1));
            Now("s", "working");
            (await held.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken)).Should().BeNull();
            asks.Pending.Select(a => a.Session).Should().Equal(["other"], "nothing is known of that one");
            asks.Answer(asks.Pending[0].Id, [["Yes"]]).Should().Be(AgentAnswerResult.Taken);
            (await unlisted)![0].Should().Equal("Yes");
        }

        [Fact]
        public void WhatIsAllowed_IsShownWhole_WithNothingHidden()
        {
            AgentAskPermission.Of("echo a\r\n\techo b", " ").Should().Be(new AgentAskPermission("echo a\n\techo b", null));
            AgentAskPermission.Of("rm \u202Etxt\u200B\u001b[2K", "Why\u2028not")!.Should().Be(new AgentAskPermission("rm \\u202etxt\\u200b\\u001b[2K", "Why\\u2028not"));
            AgentAskPermission.Of(new string('a', AgentAskPermission.Longest), null).Should().NotBeNull();
            AgentAskPermission.Of(new string('a', AgentAskPermission.Longest + 1), null).Should().BeNull("a part would not be seen");
            AgentAskPermission.Of(" \n", "Why").Should().BeNull();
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
