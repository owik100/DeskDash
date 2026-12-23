using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>What Codex 0.130.0 answered on 2026-12-23, shortened; the program is never started here.</summary>
    public class CodexLimitsTests
    {
        private static ProgramReply? Limits(string rateLimits) =>
            CodexLimits.ReadLine($$$$"""{"id":2,"result":{"rateLimits":{{{{rateLimits}}}},"rateLimitsByLimitId":{}}}""");

        private static ProgramReply? Error(int id, string message) =>
            CodexLimits.ReadLine($$$"""{"id":{{{id}}},"error":{"code":-32600,"message":"{{{message}}}"}}""");

        [Fact]
        public void TheFreePlan_HasOneLimit_Of30Days()
        {
            Limits("""{"limitId":"codex","primary":{"usedPercent":0,"windowDurationMins":43200,"resetsAt":1800643385},"secondary":null,"planType":"free"}""")
                .Should().Be(new ProgramReply(new PlanLimits(new LimitWindow(43200, 0, DateTimeOffset.FromUnixTimeSeconds(1800643385)))));
        }

        [Fact]
        public void TwoLimits_ComeWithTheShorterFirst()
        {
            var both = new ProgramReply(new PlanLimits(new LimitWindow(300, 42, null), new LimitWindow(10080, 7, null)));

            Limits("""{"primary":{"usedPercent":42,"windowDurationMins":300,"resetsAt":null},"secondary":{"usedPercent":7,"windowDurationMins":10080,"resetsAt":null}}""").Should().Be(both);
            Limits("""{"primary":{"usedPercent":7,"windowDurationMins":10080},"secondary":{"usedPercent":42,"windowDurationMins":300}}""").Should().Be(both);
            Limits("""{"primary":null,"secondary":{"usedPercent":7,"windowDurationMins":10080}}""").Should().Be(new ProgramReply(new PlanLimits(new LimitWindow(10080, 7, null))));
        }

        [Fact]
        public void ALimitOfUnknownLength_IsStillShown_AndNoneIsNoFailure()
        {
            Limits("""{"primary":{"usedPercent":120,"windowDurationMins":null,"resetsAt":-5}}""").Should().Be(new ProgramReply(new PlanLimits(new LimitWindow(null, 100, null))));
            Limits("""{"primary":null,"secondary":null}""").Should().Be(new ProgramReply(new PlanLimits(null)));
        }

        [Fact]
        public void AfterTheGreeting_TheLimitsAreAsked_WithoutParameters()
        {
            var next = CodexLimits.ReadLine("""{"id":1,"result":{"userAgent":"deskdash/0.130.0"}}""")!;

            next.Limits.Should().BeNull();
            next.Send!.Split('\n').Should().Equal("""{"method":"initialized"}""", """{"id":2,"method":"account/rateLimits/read"}""");
        }

        [Theory]
        [InlineData("codex account authentication required to read rate limits")]
        [InlineData("chatgpt authentication required to read rate limits")]
        [InlineData("failed to fetch codex rate limits: GET https://chatgpt.com/backend-api/wham/usage failed: 401 Unauthorized; content-type=text/plain")]
        public void WithoutASignInToAPlan_TheUserHasToSignIn(string message)
        {
            Error(2, message).Should().Be(new ProgramReply(PlanLimits.Without(PlanProblem.NoPlan)));
        }

        [Fact]
        public void AnyOtherError_IsAFailure_WithItsReason()
        {
            FluentActions.Invoking(() => Error(2, "Invalid request: unknown variant")).Should().Throw<PlanLimitsException>().WithMessage("*unknown variant*");
            FluentActions.Invoking(() => Error(1, "Not now")).Should().Throw<PlanLimitsException>();
            FluentActions.Invoking(() => Error(2, new string('x', 5000))).Should().Throw<PlanLimitsException>().Which.Message.Length.Should().BeLessThan(400);
            FluentActions.Invoking(() => CodexLimits.ReadLine("""{"id":2,"result":{}}""")).Should().Throw<PlanLimitsException>();
        }

        [Theory]
        [InlineData("")]
        [InlineData("npm notice: a new version")]
        [InlineData("42")]
        [InlineData("""{"method":"remoteControl/status/changed","params":{}}""")]
        [InlineData("""{"id":1,"method":"item/tool/requestUserInput","params":{}}""")]
        [InlineData("""{"id":"2","result":{}}""")]
        [InlineData("""{"id":7,"result":{}}""")]
        public void OtherLines_AreNotTheAnswer(string line)
        {
            CodexLimits.ReadLine(line).Should().BeNull();
        }
    }
}
