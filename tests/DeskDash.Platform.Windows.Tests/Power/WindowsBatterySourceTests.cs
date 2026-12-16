using DeskDash.Core.Platform;
using DeskDash.Platform.Windows;
using DeskDash.Platform.Windows.Power;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Power
{
    public class WindowsBatterySourceTests
    {
        [Fact]
        public void PowerStatus_IsRead_AsLevelPluggedAndTimeLeft()
        {
            // On battery, discharging, 64%, 2 h 11 min left.
            WindowsBatterySource.FromStatus(acLine: 0, flag: 0, percent: 64, lifeSeconds: 7860)
                .Should().Be(new BatteryReading(64, false, TimeSpan.FromSeconds(7860)));
            // Plugged in and charging (flag 8): no time left given (-1).
            WindowsBatterySource.FromStatus(acLine: 1, flag: 8, percent: 80, lifeSeconds: -1)
                .Should().Be(new BatteryReading(80, true, null));
            // Charging and low (8 + 2), critical on battery (4), high (1): all a battery.
            WindowsBatterySource.FromStatus(acLine: 1, flag: 10, percent: 30, lifeSeconds: -1).Should().Be(new BatteryReading(30, true, null));
            WindowsBatterySource.FromStatus(acLine: 0, flag: 4, percent: 3, lifeSeconds: 300).Should().Be(new BatteryReading(3, false, TimeSpan.FromMinutes(5)));
            // The mains unknown, the rest known.
            WindowsBatterySource.FromStatus(acLine: 255, flag: 1, percent: 90, lifeSeconds: 3600).Should().Be(new BatteryReading(90, null, TimeSpan.FromHours(1)));
        }

        [Fact]
        public void NoSystemBattery_IsNull()
        {
            WindowsBatterySource.FromStatus(acLine: 1, flag: 128, percent: 255, lifeSeconds: -1).Should().BeNull();
            WindowsBatterySource.FromStatus(acLine: 255, flag: 255, percent: 255, lifeSeconds: -1).Should().BeNull("nothing known at all: no battery to show");
        }

        [Fact]
        public void Capabilities_Battery_UnsupportedWithoutOne()
        {
            var none = new WindowsPlatformCapabilities(isElevated: false, battery: new Battery(null));
            none.GetStatus(PlatformFeature.Battery).Should().Be(CapabilityStatus.Unsupported("This computer has no battery"));

            var laptop = new WindowsPlatformCapabilities(isElevated: false, battery: new Battery(new BatteryReading(50, false, null)));
            laptop.GetStatus(PlatformFeature.Battery).Should().Be(CapabilityStatus.Available);
        }

        [Trait("Category", "Hardware")]
        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void ThisComputer_AnswersWithoutError()
        {
            // A desktop has none (null); a laptop has its level.
            var reading = new WindowsBatterySource().Read();
            if (reading is { Level: { } level })
            {
                level.Should().BeInRange(0, 100);
            }
        }

        private sealed class Battery(BatteryReading? reading) : IBatterySource
        {
            public BatteryReading? Read() => reading;
        }
    }
}
