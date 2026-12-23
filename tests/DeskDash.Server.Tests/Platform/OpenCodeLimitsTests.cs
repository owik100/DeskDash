using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>The answers as OpenCode's own schema describes them (packages/schema/src/usage-limits.ts); the program is never started here.</summary>
    public class OpenCodeLimitsTests
    {
        private static PlanLimits Read(string output, string errors = "") => OpenCodeLimits.ReadAnswer(output, errors);

        [Fact]
        public void TheGoPlan_HasThreeLimits_WithTheirResets()
        {
            Read("""
                {
                  "data": {
                    "budgets": [],
                    "go": {
                      "monthly": { "limited": false, "percent": 26, "resetsAt": 1794470904000 },
                      "rolling": { "limited": false, "percent": 0, "resetsAt": 1793112089174 },
                      "weekly": { "limited": true, "percent": 100.4, "resetsAt": 1793577600000 }
                    },
                    "workspace": { "id": "wrk_1", "name": "Personal", "usageURL": "https://opencode.ai/workspace/activity" }
                  },
                  "location": { "directory": "/tmp" }
                }
                """).Should().Be(new PlanLimits(
                new LimitWindow(300, 0, DateTimeOffset.FromUnixTimeMilliseconds(1793112089174)),
                new LimitWindow(10080, 100, DateTimeOffset.FromUnixTimeSeconds(1793577600)),
                new LimitWindow(43200, 26, DateTimeOffset.FromUnixTimeSeconds(1794470904))));
        }

        [Fact]
        public void ANoticeBeforeTheAnswer_AndMissingParts_DoNotHurt()
        {
            Read("""
                A new version is out.
                {"data":{"go":{"weekly":{"percent":5},"monthly":{"resetsAt":"soon"}}}}
                """).Should().Be(new PlanLimits(new LimitWindow(10080, 5, null), new LimitWindow(43200, null, null)));
        }

        [Fact]
        public void SignedOut_TheUserHasToSignIn_AndWithoutGoThereAreNoLimits()
        {
            Read("""{"location":{"directory":"/tmp"},"data":null}""").Should().Be(PlanLimits.Without(PlanProblem.NoPlan));
            Read("""{"data":{"workspace":{"id":"wrk_1"},"budgets":[]}}""").Should().Be(new PlanLimits(null));
        }

        [Theory]
        [InlineData("", "Error: Operation not found: experimental.usage.limits")]
        [InlineData("", "opencode [project]\n\nUnknown arguments: standalone, experimental.usage.limits")]
        public void AnOldVersion_HasToBeUpdated(string output, string errors)
        {
            Read(output, errors).Should().Be(PlanLimits.Without(PlanProblem.Outdated));
        }

        [Theory]
        [InlineData("", "", "*closed without*")]
        [InlineData("", "Service unavailable", "*Service unavailable*")]
        [InlineData("""{"_tag":"UnavailableError","message":"Console is down"}""", "", "*Console is down*")]
        [InlineData("{ broken", "", "*broken*")]
        public void AnythingElse_IsAFailure_WithItsReason(string output, string errors, string said)
        {
            FluentActions.Invoking(() => Read(output, errors)).Should().Throw<PlanLimitsException>().WithMessage(said);
        }
    }
}
