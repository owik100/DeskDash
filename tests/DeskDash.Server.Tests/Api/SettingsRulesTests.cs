using System.Text.Json.Nodes;
using DeskDash.Server.Api.Admin;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Api
{
    public class SettingsRulesTests
    {
        [Theory]
        [InlineData("{}")]
        [InlineData("""{ "Server": { "Port": 5267, "AllowLan": true } }""")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "" } }""")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "http://localhost:8085/data.json" } }""")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": 2.5 } }""")]
        [InlineData("""{ "Thresholds": { "gpu.0.temp": { "Warning": 80 } } }""")]
        [InlineData("""{ "Something": { "Else": [1, 2] } }""")]
        public void Valid(string json)
        {
            SettingsRules.Validate(JsonNode.Parse(json)!.AsObject()).Should().BeEmpty();
        }

        [Theory]
        [InlineData("""{ "Server": 5267 }""", "Server must be an object")]
        [InlineData("""{ "server": { "port": 0 } }""", "Server.Port")]
        [InlineData("""{ "Server": { "Port": 52.5 } }""", "Server.Port")]
        [InlineData("""{ "Server": { "Port": "5267" } }""", "Server.Port")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "ftp://pc/data.json" } }""", "http(s) address")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": 0 } }""", "above 0")]
        [InlineData("""{ "Thresholds": { "cpu.usage": 80 } }""", "Thresholds.cpu.usage must be an object")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Critical": "high" } } }""", "Thresholds.cpu.usage.Critical must be a number")]
        public void Invalid(string json, string error)
        {
            SettingsRules.Validate(JsonNode.Parse(json)!.AsObject()).Should().ContainSingle().Which.Should().Contain(error);
        }
    }
}
