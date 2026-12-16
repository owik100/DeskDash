using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class CpuFanChoiceTests
    {
        private static readonly LhmFan[] Generic = [new("/lpc/a/0/fan/0", "Fan #1", 642), new("/lpc/a/0/fan/4", "Fan #5", 696)];

        [Fact]
        public void TheChosenFan_ByItsId()
        {
            CpuFanChoice.Pick(Generic, "/lpc/a/0/fan/4").Should().Be(Generic[1]);
        }

        [Fact]
        public void AChosenFanNoLongerReported_IsNone_NotAnother()
        {
            CpuFanChoice.Pick(Generic, "/lpc/a/0/fan/2").Should().BeNull();
        }

        [Fact]
        public void Automatic_TakesOnlyAFanNamedCpu_NeverAGuess()
        {
            CpuFanChoice.Pick(Generic, "").Should().BeNull("Fan #1 is often the CPU's, but not always");
            LhmFan[] named = [new("/lpc/a/0/fan/0", "System Fan #1", 900), new("/lpc/a/0/fan/1", "CPU Fan", 1100), new("/lpc/a/0/fan/2", "CPU OPT", 0)];
            CpuFanChoice.Pick(named, "").Should().Be(named[1]);
        }
    }
}
