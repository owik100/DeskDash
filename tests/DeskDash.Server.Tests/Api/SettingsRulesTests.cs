using System.Text.Json.Nodes;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Hosting;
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
        [InlineData("""{ "Server": { "Port": 5267, "SecurePort": 5268 } }""")]
        [InlineData("""{ "libreHardwareMonitor": { "dataUrl": "" } }""")]
        [InlineData("""{ "libreHardwareMonitor": { "dataUrl": "http://localhost:8085/data.json" } }""")]
        [InlineData("""{ "demand": { "httpLeaseSeconds": 2.5 } }""")]
        [InlineData("""{ "usb": { "autoForward": true, "adbPath": "" } }""")]
        [InlineData("""{ "Usb": { "AdbPath": "D:/Android/platform-tools" } }""")]
        [InlineData("""{ "Network": { "Adapter": "" } }""")]
        [InlineData("""{ "network": { "adapter": "0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a01" } }""")]
        [InlineData("""{ "logs": { "writeToFile": false } }""")]
        [InlineData("""{ "network": { "pingHost": "1.1.1.1" } }""")]
        [InlineData("""{ "network": { "pingHost": "router.local" } }""")]
        [InlineData("""{ "Network": { "PingHost": "" } }""")]
        [InlineData("""{ "libreHardwareMonitor": { "cpuFan": "/lpc/it8689e/0/fan/0" } }""")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "", "CpuFan": "" } }""")]
        [InlineData("""{ "network": { "pingHost": "fe80::1" } }""")]
        [InlineData("""{ "browser": { "enabled": true } }""")]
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
        [InlineData("""{ "Server": { "SecurePort": 70000 } }""", "Server.SecurePort")]
        [InlineData("""{ "Server": { "Port": 6000, "SecurePort": 6000 } }""", "Server.SecurePort must differ")]
        [InlineData("""{ "Server": { "DevHttp": true } }""", "Server.DevHttp")]
        [InlineData("""{ "Server": { "AllowLan": true } }""", "Unknown setting 'Server.AllowLan'")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": "ftp://pc/data.json" } }""", "http(s) address")]
        [InlineData("""{ "LibreHardwareMonitor": { "DataUrl": null } }""", "http(s) address")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": 0 } }""", "above 0")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": null } }""", "above 0")]
        [InlineData("""{ "Demand": { "HttpLeaseSeconds": 1e12 } }""", "at most 3600")]
        [InlineData("""{ "thresholds": { "cpu.usage": { "warning": 80, "critical": 95 } } }""", "Unknown setting 'thresholds'")]
        [InlineData("""{ "usb": { "autoForward": "yes" } }""", "Usb.AutoForward must be true or false")]
        [InlineData("""{ "usb": { "adbPath": null } }""", "Usb.AdbPath must be text")]
        [InlineData("""{ "network": { "adapter": 5 } }""", "Network.Adapter must be text: a network card's id, or empty for automatic.")]
        [InlineData("""{ "network": { "card": "" } }""", "card")]
        [InlineData("""{ "network": { "pingHost": "not a host" } }""", "Network.PingHost must be a host name or an IP address, or empty to turn the ping off.")]
        [InlineData("""{ "network": { "pingHost": 5 } }""", "Network.PingHost must be a host name or an IP address")]
        [InlineData("""{ "usb": { "serial": "R1" } }""", "Unknown setting 'Usb.serial'")]
        [InlineData("""{ "libreHardwareMonitor": { "cpuFan": 5 } }""", "LibreHardwareMonitor.CpuFan must be text: a fan's id, or empty for automatic.")]
        [InlineData("""{ "logs": { "writeToFile": "no" } }""", "Logs.WriteToFile must be true or false")]
        [InlineData("""{ "browser": { "enabled": "yes" } }""", "Browser.Enabled must be true or false")]
        public void Invalid(string json, string error)
        {
            SettingsRules.Validate(JsonNode.Parse(json)!.AsObject()).Should().ContainSingle().Which.Should().Contain(error);
        }
    }

    /// <summary>The same table as web/admin/src/settings-form.test.ts: the panel and the server take the same hosts.</summary>
    public class PingHostTests
    {
        [Theory]
        [InlineData("1.1.1.1")]
        [InlineData("router.local")]
        [InlineData("ROUTER.Local")]
        [InlineData("localhost")]
        [InlineData("my_host")]
        [InlineData("under_score.com")]
        [InlineData("fe80::1")]
        [InlineData("::1")]
        [InlineData("2606:4700:4700::1111")]
        [InlineData("example.com.")]
        public void Taken(string host) => DeskSettings.IsPingHost(host).Should().BeTrue();

        [Theory]
        [InlineData("http://example.com", 0)]
        [InlineData("not a host", 0)]
        [InlineData("a/b", 0)]
        [InlineData("-x.com", 0)]
        [InlineData("x-.com", 0)]
        [InlineData("1.2.3.4:27015", 0)]
        [InlineData("dead:beef", 0)]
        [InlineData(":::::", 0)]
        [InlineData("1::2::3", 0)]
        [InlineData("fe80::1%12", 0)]
        [InlineData("[::1]", 0)]
        [InlineData("zażółć.pl", 0)]
        [InlineData("aaaa", 254)]
        public void Refused(string host, int repeat) =>
            DeskSettings.IsPingHost(repeat > 0 ? new string(host[0], repeat) : host).Should().BeFalse();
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

            SettingsMerge.Apply(file, change);

            file.ToJsonString().Should().Be(
                """{"server":{"port":6000,"note":"mine"},"Platform":"windows","Dashboards":{"Path":"d"},"Demand":{"HttpLeaseSeconds":10}}""");
        }

        [Fact]
        public void AnOldThresholdsSection_IsLeftAsItIs()
        {
            var file = JsonNode.Parse("""{ "Thresholds": { "cpu.usage": { "Warning": 1, "Critical": 2 } } }""")!.AsObject();

            SettingsMerge.Apply(file, JsonNode.Parse("""{ "demand": { "httpLeaseSeconds": 10 } }""")!.AsObject());

            file.ToJsonString().Should().Be(
                """{"Thresholds":{"cpu.usage":{"Warning":1,"Critical":2}},"Demand":{"HttpLeaseSeconds":10}}""");
        }

        [Fact]
        public void ASectionThatIsNotAnObject_IsReplaced()
        {
            var file = JsonNode.Parse("""{ "LibreHardwareMonitor": "off" }""")!.AsObject();

            SettingsMerge.Apply(file, JsonNode.Parse("""{ "libreHardwareMonitor": { "dataUrl": "" } }""")!.AsObject());

            file.ToJsonString().Should().Be("""{"LibreHardwareMonitor":{"DataUrl":""}}""");
        }
    }
}
