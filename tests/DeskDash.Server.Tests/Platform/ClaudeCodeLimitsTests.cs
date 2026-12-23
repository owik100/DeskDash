using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>What Claude Code 2.1.357 answered on 2026-12-23, shortened; the program is never started here.</summary>
    public class ClaudeCodeLimitsTests
    {
        private static string Answer(string usage) =>
            $$$"""{"type":"control_response","response":{"subtype":"success","request_id":"deskdash","response":{{{usage}}}}}""";

        [Fact]
        public void BothLimits_AreRead_WithTheirResets()
        {
            var limits = ClaudeCodeLimits.ReadLine(Answer("""
                {"session":{"total_cost_usd":0,"model_usage":{}},"subscription_type":"team","rate_limits_available":true,
                 "rate_limits":{"five_hour":{"utilization":8,"utilization_precise":7.6,"resets_at":"2026-12-23T16:30:00+00:00","limit_dollars":null},
                                "seven_day":{"utilization":25,"utilization_precise":24.8,"resets_at":"2026-12-29T07:00:00+00:00"},
                                "seven_day_opus":null},"behaviors":null}
                """));

            limits.Should().Be(new PlanLimits(
                new LimitWindow(300, 8, new DateTimeOffset(2026, 12, 23, 16, 30, 0, TimeSpan.Zero)),
                new LimitWindow(10080, 25, new DateTimeOffset(2026, 12, 29, 7, 0, 0, TimeSpan.Zero))));
        }

        [Fact]
        public void AWindowNotStarted_HasNoReset_AndAMissingOneIsNoLimitOfThePlan()
        {
            var limits = ClaudeCodeLimits.ReadLine(Answer("""{"rate_limits_available":true,"rate_limits":{"five_hour":{"utilization":0,"resets_at":null},"seven_day":null}}"""));

            limits.Should().Be(new PlanLimits(new LimitWindow(300, 0, null)));
        }

        [Fact]
        public void APlanWithoutThe5HourLimit_HasTheOtherOne_AndALimitWithoutAPercentageIsNotKnown()
        {
            ClaudeCodeLimits.ReadLine(Answer("""{"rate_limits_available":true,"rate_limits":{"five_hour":null,"seven_day":{"utilization":null,"resets_at":null}}}"""))
                .Should().Be(new PlanLimits(new LimitWindow(10080, null, null)));
        }

        [Fact]
        public void WithoutAPlan_TheUserHasToSignIn()
        {
            ClaudeCodeLimits.ReadLine(Answer("""{"subscription_type":null,"rate_limits_available":false,"rate_limits":null}"""))
                .Should().Be(PlanLimits.Without(PlanProblem.NoPlan));
        }

        [Theory]
        [InlineData("""{"rate_limits_available":true,"rate_limits":null}""")]
        [InlineData("[]")]
        public void AnAnswerWithoutLimits_IsAFailure(string usage)
        {
            var read = () => ClaudeCodeLimits.ReadLine(Answer(usage));

            read.Should().Throw<PlanLimitsException>();
        }

        [Fact]
        public void AVersionThatDoesNotKnowTheQuestion_IsAFailure_WithItsReason()
        {
            var read = () => ClaudeCodeLimits.ReadLine("""{"type":"control_response","response":{"subtype":"error","request_id":"deskdash","error":"Unsupported"}}""");

            read.Should().Throw<PlanLimitsException>().WithMessage("*Unsupported*");
        }

        [Theory]
        [InlineData("")]
        [InlineData("npm notice: a new version")]
        [InlineData("42")]
        [InlineData("""{"type":"system","subtype":"init"}""")]
        [InlineData("""{"type":"control_response","response":{"subtype":"success","request_id":"other","response":{}}}""")]
        public void OtherLines_AreNotTheAnswer(string line)
        {
            ClaudeCodeLimits.ReadLine(line).Should().BeNull();
        }

        [Fact]
        public void TheProgram_IsFoundInPath_ThenWhereItsInstallersPutIt()
        {
            var root = Path.GetTempPath();
            string At(params string[] parts) => Path.Combine([root, .. parts]);
            string? Find(params string[] there) => InstalledProgram.Locate(
                "claude", string.Join(Path.PathSeparator, "relative", $"\"{At("first")}\"", At("second")), At("home"), At("roaming"), At("own"), windows: true, there.Contains);

            Find(At("second", "claude.exe"), At("home", ".local", "bin", "claude.exe")).Should().Be(At("second", "claude.exe"));
            Find(At("first", "claude.cmd"), At("second", "claude.exe")).Should().Be(At("first", "claude.cmd"));
            Find(At("home", ".local", "bin", "claude.exe")).Should().Be(At("home", ".local", "bin", "claude.exe"));
            Find(At("roaming", "npm", "claude.cmd")).Should().Be(At("roaming", "npm", "claude.cmd"));
            Find(At("own", "claude.exe")).Should().Be(At("own", "claude.exe"));
            Find(Path.Combine("relative", "claude.exe")).Should().BeNull("only a whole path is started");
            Find().Should().BeNull();
            InstalledProgram.Locate("claude", null, At("home"), At("roaming"), null, windows: false, _ => true).Should().Be(At("home", ".local", "bin", "claude"));
        }
    }
}
