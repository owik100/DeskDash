using DeskDash.Core.Devices;
using DeskDash.Server.Transports.SignalR;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The name a client gives in Hello, as the log shows it (also for clients that are refused).</summary>
    public class DeskHubNameTests
    {
        [Theory]
        [InlineData(null, "unnamed")]
        [InlineData("   ", "unnamed")]
        [InlineData("  Pixel 7  ", "Pixel 7")]
        [InlineData("Pixel\r\n2026-12-14 fail: forged line", "Pixel  2026-12-14 fail: forged line")]
        [InlineData("Tab\tlet", "Tab let")]
        public void NameForLog_IsCleaned(string? given, string expected)
        {
            DeskHub.NameForLog(given).Should().Be(expected);
        }

        [Fact]
        public void ALongName_IsCut_WithAnEllipsis()
        {
            var name = DeskHub.NameForLog(new string('x', 10_000));

            name.Should().Be(new string('x', DeviceRegistry.MaxNameLength) + "…");
        }

        [Fact]
        public void TheCut_DoesNotSplitAnEmoji()
        {
            var given = new string('x', DeviceRegistry.MaxNameLength - 1) + "📱📱";

            var name = DeskHub.NameForLog(given);

            name.Should().Be(new string('x', DeviceRegistry.MaxNameLength - 1) + "…");
        }
    }
}
