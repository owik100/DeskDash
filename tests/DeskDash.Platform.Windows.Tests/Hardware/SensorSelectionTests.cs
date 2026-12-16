using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using LibreHardwareMonitor.Hardware;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class SensorSelectionTests
    {
        private static SensorReading[] Sensors(params (string Name, double Value)[] sensors) =>
            sensors.Select(s => new SensorReading(s.Name, s.Value)).ToArray();

        // ---------- CPU temperature ----------

        [Fact]
        public void CpuTemperature_Intel_UsesPackage()
        {
            var sensors = Sensors(
                ("CPU Core #1", 40), ("CPU Core #2", 44), ("CPU Package", 52), ("Core Max", 60), ("Core Average", 42));

            SensorSelection.CpuTemperature(sensors).Should().Be(52);
        }

        [Fact]
        public void CpuTemperature_WithoutPackage_UsesCoreAverageSensor()
        {
            var sensors = Sensors(("CPU Core #1", 40), ("CPU Core #2", 50), ("Core Max", 50), ("Core Average", 45));

            SensorSelection.CpuTemperature(sensors).Should().Be(45);
        }

        [Fact]
        public void CpuTemperature_WithoutPackageOrAverage_AveragesCoresAndSkipsMax()
        {
            var sensors = Sensors(("CPU Core #1", 40), ("CPU Core #2", 50), ("Core Max", 90));

            SensorSelection.CpuTemperature(sensors).Should().Be(45);
        }

        [Fact]
        public void CpuTemperature_AmdTctl_IsUsed()
        {
            var sensors = Sensors(("Core (Tctl/Tdie)", 61.5), ("CCD1 (Tdie)", 58));

            SensorSelection.CpuTemperature(sensors).Should().Be(61.5);
        }

        [Fact]
        public void CpuTemperature_UnknownNames_UsesFirstSensor()
        {
            SensorSelection.CpuTemperature(Sensors(("Temperature #1", 47), ("Temperature #2", 49))).Should().Be(47);
        }

        [Fact]
        public void CpuTemperature_NoSensors_IsNull()
        {
            SensorSelection.CpuTemperature([]).Should().BeNull();
        }

        // ---------- GPU usage ----------

        [Fact]
        public void GpuUsage_PrefersD3D3D_LikeTaskManager()
        {
            var sensors = Sensors(("GPU Core", 80), ("GPU Memory Controller", 20), ("D3D 3D", 35), ("D3D Copy", 1));

            SensorSelection.GpuUsage(sensors).Should().Be(35);
        }

        [Fact]
        public void GpuUsage_WithoutD3D_UsesGpuCore()
        {
            SensorSelection.GpuUsage(Sensors(("GPU Memory", 30), ("GPU Core", 64))).Should().Be(64);
        }

        [Fact]
        public void GpuUsage_FallsBackToAnySensorWith3DThenCore()
        {
            SensorSelection.GpuUsage(Sensors(("GPU Video Engine", 5), ("3D Engine", 22))).Should().Be(22);
            SensorSelection.GpuUsage(Sensors(("GPU Video Engine", 5), ("Shader Core", 18))).Should().Be(18);
        }

        [Fact]
        public void GpuUsage_UnknownNames_UsesFirstSensor()
        {
            SensorSelection.GpuUsage(Sensors(("GPU Bus", 3), ("GPU Memory", 30))).Should().Be(3);
        }

        [Fact]
        public void GpuUsage_NoSensors_IsNull()
        {
            SensorSelection.GpuUsage([]).Should().BeNull();
        }

        [Fact]
        public void GpuUsage_ZeroIsAValue_NotMissing()
        {
            SensorSelection.GpuUsage(Sensors(("D3D 3D", 0), ("GPU Core", 50))).Should().Be(0);
        }

        // ---------- GPU temperature ----------

        [Fact]
        public void GpuTemperature_PrefersGpuCore()
        {
            SensorSelection.GpuTemperature(Sensors(("GPU Hot Spot", 75), ("GPU Memory Junction", 70), ("GPU Core", 62)))
                .Should().Be(62);
        }

        [Fact]
        public void GpuTemperature_WithoutCore_SkipsHotSpot()
        {
            SensorSelection.GpuTemperature(Sensors(("GPU Hot Spot", 75), ("GPU Memory Junction", 70))).Should().Be(70);
        }

        [Fact]
        public void GpuTemperature_OnlyHotSpot_UsesIt()
        {
            SensorSelection.GpuTemperature(Sensors(("GPU Hot Spot", 75))).Should().Be(75);
        }

        [Fact]
        public void GpuTemperature_NoSensors_IsNull()
        {
            SensorSelection.GpuTemperature([]).Should().BeNull();
        }

        // ---------- CPU power ----------

        [Fact]
        public void CpuPower_IsThePackage_OrNothing()
        {
            SensorSelection.CpuPower(Sensors(("CPU Cores", 30), ("CPU Package", 41), ("CPU Memory", 2))).Should().Be(41);
            SensorSelection.CpuPower(Sensors(("Core #1 (SMU)", 4), ("Package", 45))).Should().Be(45);
            SensorSelection.CpuPower(Sensors(("Core #1 (SMU)", 4), ("Core #2 (SMU)", 5))).Should().BeNull("one core is not the CPU's power");
            SensorSelection.CpuPower([]).Should().BeNull();
        }

        // ---------- GPU power and fan ----------

        [Fact]
        public void GpuPower_PrefersThePackage_ThenTheBoard_ThenAny()
        {
            SensorSelection.GpuPower(Sensors(("GPU Core", 90), ("GPU Package", 160), ("GPU SoC", 12))).Should().Be(160);
            SensorSelection.GpuPower(Sensors(("GPU Core", 90), ("GPU Board Power", 140))).Should().Be(140);
            SensorSelection.GpuPower(Sensors(("GPU Total", 150), ("GPU Core", 90))).Should().Be(150);
            SensorSelection.GpuPower(Sensors(("GPU Core", 90))).Should().Be(90);
        }

        [Fact]
        public void GpuPower_OnAmdWithoutPackage_TakesThePptOfTheWholeChip_NotTheCore()
        {
            SensorSelection.GpuPower(Sensors(("GPU Core", 60), ("GPU SoC", 10), ("GPU PPT", 120))).Should().Be(120);
            SensorSelection.GpuPower(Sensors(("GPU Core", 60), ("GPU Power", 110))).Should().Be(110);
            SensorSelection.GpuPower([]).Should().BeNull();
        }

        [Fact]
        public void GpuSupport_AFanCountsWhenListed_EvenBeforeItHasAValue()
        {
            // Read once at startup: a fan that has no value yet must not stay "not supported" until a restart.
            var support = SensorSelection.GpuSupport([(SensorType.Fan, false), (SensorType.Control, false)]);

            support.Should().Be(new GpuSensorSupport(Power: false, FanRpm: true, FanPercent: true));
        }

        [Fact]
        public void GpuSupport_PowerCountsOnlyWithAValue()
        {
            // Intel graphics list "GPU Power" but measure it only for programs with admin rights.
            SensorSelection.GpuSupport([(SensorType.Power, false)]).Power.Should().BeFalse();
            SensorSelection.GpuSupport([(SensorType.Power, false), (SensorType.Power, true)]).Power.Should().BeTrue();
            SensorSelection.GpuSupport([(SensorType.Temperature, true), (SensorType.Load, true)])
                .Should().Be(new GpuSensorSupport(false, false, false));
        }

        [Fact]
        public void GpuFan_IsTheFastestFan()
        {
            SensorSelection.GpuFan(Sensors(("GPU Fan 1", 1450), ("GPU Fan 2", 1510))).Should().Be(1510);
            SensorSelection.GpuFan(Sensors(("GPU Fan", 0))).Should().Be(0, "stopped while cool");
            SensorSelection.GpuFan([]).Should().BeNull();
        }
    }
}
