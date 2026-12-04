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
        [InlineData("""{ "server": { "port": 5267 } }""")]
        [InlineData("""{ "Server": { "Port": 5267 } }""")]
        [InlineData("""{ "libreHardwareMonitor": { "dataUrl": "" } }""")]
        [InlineData("""{ "libreHardwareMonitor": { "dataUrl": "http://localhost:8085/data.json" } }""")]
        [InlineData("""{ "demand": { "httpLeaseSeconds": 2.5 } }""")]
        [InlineData("""{ "thresholds": {} }""")]
        [InlineData("""{ "thresholds": { "gpu.0.temp": { "warning": 80, "critical": 80 } } }""")]
        [InlineData("""{ "thresholds": { "cpu.usage": { "warning": 80, "critical": 95, "warningColor": "#f59e0b", "criticalColor": "rose", "blink": false } } }""")]
        [InlineData("""{ "thresholds": { "cpu.usage": { "warning": 80, "critical": 95, "warningColor": null, "criticalColor": "#ABC" } } }""")]
        public void Valid(string json)
        {
            SettingsRules.Validate(JsonNode.Parse(json)!.AsObject()).Should().BeEmpty();
        }

        [Theory]
        [InlineData("""{ "Something": { "Else": 1 } }""", "Unknown setting 'Something'")]
        [InlineData("""{ "server": { "prot": 5267 } }""", "Unknown setting 'Server.prot'")]
        [InlineData("""{ "Server": 5267 }""", "Server must be an object")]
        [InlineData("""{ "server": { "port": 0 } }""", "Server.Port")]
        [InlineData("""{ "Server": { "Port": 52.5 } }""", "Server.Port")]
        [InlineData("""{ "Server": { "Port": "5267" } }""", "Server.Port")]
        [InlineData("""{ "Server": { "AllowLan": true } }""", "Unknown setting 'Server.AllowLan'")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "ftp://pc/data.json" } }""", "http(s) address")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": null } }""", "http(s) address")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": 0 } }""", "above 0")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": null } }""", "above 0")]
        [InlineData("""{ "Thresholds": { "cpu.usage": 80 } }""", "Thresholds.cpu.usage must be an object")]
        [InlineData("""{ "Thresholds": { "CPU usage": { "Warning": 1, "Critical": 2 } } }""", "not a data key")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 80 } } }""", "Thresholds.cpu.usage.Critical must be a number")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": "high" } } }""", "Thresholds.cpu.usage.Critical must be a number")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 95, "Critical": 80 } } }""", "Warning (95) must not be above Critical (80)")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2, "Color": "red" } } }""", "Unknown setting 'Thresholds.cpu.usage.Color'")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2, "WarningColor": "Dark Orange" } } }""", "Thresholds.cpu.usage.WarningColor must be a palette name")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2, "CriticalColor": "#12" } } }""", "Thresholds.cpu.usage.CriticalColor must be a palette name")]
        [InlineData("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2, "Blink": "yes" } } }""", "Thresholds.cpu.usage.Blink must be true or false")]
        public void Invalid(string json, string error)
        {
            SettingsRules.Validate(JsonNode.Parse(json)!.AsObject()).Should().ContainSingle().Which.Should().Contain(error);
        }
    }

    public class SettingsMergeTests
    {
        [Fact]
        public void ChangesOnlyWhatIsSent_AndKeepsTheRest()
        {
            var file = JsonNode.Parse("""
                { "server": { "port": 5267, "note": "mine" }, "Platform": "windows", "Dashboards": { "Path": "d" } }
                """)!.AsObject();
            var change = JsonNode.Parse("""{ "Server": { "Port": 6000 }, "demand": { "httpLeaseSeconds": 10 } }""")!.AsObject();

            SettingsMerge.Apply(file, change, []);

            file.ToJsonString().Should().Be(
                """{"server":{"port":6000,"note":"mine"},"Platform":"windows","Dashboards":{"Path":"d"},"Demand":{"HttpLeaseSeconds":10}}""");
        }

        [Fact]
        public void Thresholds_AreReplaced_AndRemovedDefaultsAreTurnedOff()
        {
            var file = JsonNode.Parse("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2 }, "my.key": { "Warning": 1, "Critical": 2 } } }""")!.AsObject();
            var change = JsonNode.Parse("""{ "thresholds": { "cpu.usage": { "warning": 70, "critical": 90 } } }""")!.AsObject();

            SettingsMerge.Apply(file, change, ["cpu.usage", "cpu.temp"]);

            file.ToJsonString().Should().Be(
                """{"Thresholds":{"cpu.usage":{"Warning":70,"Critical":90},"cpu.temp":"off"}}""");
        }

        [Fact]
        public void Thresholds_KeepTheirColorsAndBlink_LeavingOutWhatIsNull()
        {
            var file = new JsonObject();
            var change = JsonNode.Parse("""
                { "thresholds": { "cpu.usage": { "warning": 70, "critical": 90, "warningColor": null, "criticalColor": "rose", "blink": false } } }
                """)!.AsObject();

            SettingsMerge.Apply(file, change, []);

            file.ToJsonString().Should().Be(
                """{"Thresholds":{"cpu.usage":{"Warning":70,"Critical":90,"CriticalColor":"rose","Blink":false}}}""");
        }

        [Fact]
        public void ASectionThatIsNotAnObject_IsReplaced()
        {
            var file = JsonNode.Parse("""{ "LibreHardwareMonitor": "off" }""")!.AsObject();

            SettingsMerge.Apply(file, JsonNode.Parse("""{ "libreHardwareMonitor": { "dataUrl": "" } }""")!.AsObject(), []);

            file.ToJsonString().Should().Be("""{"LibreHardwareMonitor":{"DataUrl":""}}""");
        }
    }
}
