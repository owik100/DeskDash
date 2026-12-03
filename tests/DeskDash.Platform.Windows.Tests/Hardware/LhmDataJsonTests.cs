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
