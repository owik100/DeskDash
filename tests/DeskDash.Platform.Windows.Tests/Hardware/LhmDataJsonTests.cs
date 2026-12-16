using System.Text;
using System.Text.Json;
using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class LhmDataJsonTests
    {
        private static double? CpuTemperature(string json) => LhmDataJson.CpuTemperature(Encoding.UTF8.GetBytes(json));

        [Fact]
        public void Intel_UsesCpuPackage_NotTheMotherboardOrGpu()
        {
            CpuTemperature(LhmSamples.IntelPolish).Should().Be(24.0);
        }

        [Fact]
        public void Intel_ReadsOnlyCpuTemperatures_InTreeOrder()
        {
            using var document = JsonDocument.Parse(LhmSamples.IntelPolish);

            LhmDataJson.CpuTemperatures(document.RootElement).Should().Equal(
                new SensorReading("Core Max", 22.0),
                new SensorReading("Core Average", 20.9),
                new SensorReading("P-Core #1", 22.0),
                new SensorReading("E-Core #1", 20.0),
                new SensorReading("CPU Package", 24.0),
                new SensorReading("P-Core #1 Distance to TjMax", 78.0));
        }

        [Fact]
        public void CpuPower_Intel_IsTheCpuPackage()
        {
            LhmDataJson.Read(Encoding.UTF8.GetBytes(LhmSamples.IntelPolish)).Should().Be(new LhmCpu(Temperature: 24.0, Power: 5.9));
        }

        [Fact]
        public void CpuPower_Amd_IsThePackage_NotTheCoresOrTheGpu()
        {
            const string json = """
                {"Text":"Sensor","Children":[
                 {"Text":"AMD Ryzen 7 5800X","HardwareId":"/amdcpu/0","Children":[
                  {"Text":"Core #1 (SMU)","Value":"4.1 W","SensorId":"/amdcpu/0/power/1","Type":"Power","Children":[]},
                  {"Text":"Package","Value":"45.2 W","SensorId":"/amdcpu/0/power/0","Type":"Power","Children":[]},
                  {"Text":"Core (Tctl/Tdie)","Value":"61.5 °C","SensorId":"/amdcpu/0/temperature/2","Type":"Temperature","Children":[]}]},
                 {"Text":"Radeon","HardwareId":"/gpu-amd/0","Children":[
                  {"Text":"GPU Package","Value":"160.0 W","SensorId":"/gpu-amd/0/power/0","Type":"Power","Children":[]}]}]}
                """;

            LhmDataJson.Read(Encoding.UTF8.GetBytes(json)).Power.Should().Be(45.2);
        }

        [Fact]
        public void CpuPower_WithoutCpuPowerSensors_IsNull()
        {
            LhmDataJson.Read(Encoding.UTF8.GetBytes(LhmSamples.AmdEnglish)).Should().Be(new LhmCpu(Temperature: 61.5, Power: null));
        }

        [Fact]
        public void BoardFans_AreTheMotherboardsFans_InTreeOrder_NotTheGpusOrTheControls()
        {
            using var document = JsonDocument.Parse(LhmSamples.BoardFans);

            LhmDataJson.BoardFans(document.RootElement).Should().Equal(
                new LhmFan("/lpc/it8689e/0/fan/0", "Fan #1", 642),
                new LhmFan("/lpc/it8689e/0/fan/1", "Fan #2", 0),
                new LhmFan("/lpc/it8689e/0/fan/4", "Fan #5", 696),
                new LhmFan("/lpc/it8689e/0/fan/5", "Fan #6", null));
        }

        [Fact]
        public void Amd_UsesTctlTdie_WithDecimalDots()
        {
            CpuTemperature(LhmSamples.AmdEnglish).Should().Be(61.5);
        }

        [Fact]
        public void WithoutCpuTemperatureSensors_IsNull()
        {
            CpuTemperature(LhmSamples.WithoutCpuTemperature).Should().BeNull();
        }

        [Fact]
        public void TwoCpus_UsesTheFirst()
        {
            var json = """
                {"Text":"Sensor","Children":[
                 {"Text":"Xeon A","HardwareId":"/intelcpu/0","Children":[
                  {"Text":"CPU Package","Value":"50,0 °C","SensorId":"/intelcpu/0/temperature/0","Children":[]}]},
                 {"Text":"Xeon B","HardwareId":"/intelcpu/1","Children":[
                  {"Text":"CPU Package","Value":"70,0 °C","SensorId":"/intelcpu/1/temperature/0","Children":[]}]}]}
                """;

            CpuTemperature(json).Should().Be(50.0);
        }

        [Fact]
        public void SensorsWithoutAValue_AreSkipped()
        {
            var json = """
                {"Text":"Sensor","Children":[
                 {"Text":"CPU Package","Value":"","SensorId":"/intelcpu/0/temperature/0","Children":[]},
                 {"Text":"Core Average","Value":"45,5 °C","SensorId":"/intelcpu/0/temperature/1","Children":[]}]}
                """;

            CpuTemperature(json).Should().Be(45.5);
        }

        [Theory]
        [InlineData("{}")]
        [InlineData("[]")]
        [InlineData("""{"Children":"not a list"}""")]
        public void UnexpectedShape_IsNull(string json)
        {
            CpuTemperature(json).Should().BeNull();
        }

        [Fact]
        public void NotJson_Throws()
        {
            var read = () => CpuTemperature("<html>Not found</html>");

            read.Should().Throw<JsonException>();
        }

        [Theory]
        [InlineData("24,0 °C", 24.0)]
        [InlineData("61.5 °C", 61.5)]
        [InlineData("-5,5 °C", -5.5)]
        [InlineData("1200 RPM", 1200.0)]
        [InlineData("16193,3 MB", 16193.3)]
        [InlineData("1.234,5 MB", 1234.5)]
        [InlineData("1,234.5 MB", 1234.5)]
        [InlineData("45°C", 45.0)]
        [InlineData("  4,0 %  ", 4.0)]
        public void ParseValue_ReadsTheLeadingNumber(string text, double expected)
        {
            LhmDataJson.ParseValue(text).Should().BeApproximately(expected, 1e-9);
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("   ")]
        [InlineData("Value")]
        [InlineData("NaN")]
        [InlineData("- °C")]
        public void ParseValue_WithoutANumber_IsNull(string? text)
        {
            LhmDataJson.ParseValue(text).Should().BeNull();
        }
    }
}
