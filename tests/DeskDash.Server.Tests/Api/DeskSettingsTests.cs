using System.Text;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace DeskDash.Server.Tests.Api
{
    public class DeskSettingsTests
    {
        private static IConfiguration Layers(params string[] jsonFiles)
        {
            var builder = new ConfigurationBuilder();
            foreach (var json in jsonFiles)
            {
                builder.AddJsonStream(new MemoryStream(Encoding.UTF8.GetBytes(json)));
            }

            return builder.Build();
        }

        [Fact]
        public void CpuFan_IsReadFromTheLibreHardwareMonitorSection_Trimmed_AndAutomaticWhenMissing()
        {
            var settings = DeskSettings.Read(Layers("""{ "LibreHardwareMonitor": { "CpuFan": " /lpc/it8689e/0/fan/0 " } }"""), DeskSettings.Defaults, out var problems);

            settings.CpuFan.Should().Be("/lpc/it8689e/0/fan/0");
            problems.Should().BeEmpty();
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).CpuFan.Should().Be("");
        }

        [Fact]
        public void NetworkAdapter_IsReadFromItsSection_Trimmed_AndAutomaticWhenMissing()
        {
            var settings = DeskSettings.Read(Layers("""{ "Network": { "Adapter": " 0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a01 " } }"""), DeskSettings.Defaults, out var problems);

            settings.NetworkAdapter.Should().Be("0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a01");
            problems.Should().BeEmpty();
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).NetworkAdapter.Should().Be("");
        }

        [Fact]
        public void PingHost_IsReadFromTheNetworkSection_Trimmed_Cloudflare_WhenMissing_AndEmptyTurnsItOff()
        {
            DeskSettings.Read(Layers("""{ "Network": { "PingHost": " 192.168.0.1 " } }"""), DeskSettings.Defaults, out var problems)
                .PingHost.Should().Be("192.168.0.1");
            problems.Should().BeEmpty();
            DeskSettings.Read(Layers("""{ "Network": { "PingHost": "router.local" } }"""), DeskSettings.Defaults, out _).PingHost.Should().Be("router.local");
            DeskSettings.Read(Layers("""{ "Network": { "PingHost": "" } }"""), DeskSettings.Defaults, out _).PingHost.Should().Be("");
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).PingHost.Should().Be("1.1.1.1");
        }

        [Fact]
        public void PingHost_ThatIsNoHost_IsReported_AndTheFallbackUsed()
        {
            var settings = DeskSettings.Read(Layers("""{ "Network": { "PingHost": "http://example.com/" } }"""), DeskSettings.Defaults, out var problems);

            settings.PingHost.Should().Be("1.1.1.1");
            problems.Should().ContainSingle().Which.Should().Contain("Network.PingHost");
        }

        [Fact]
        public void Usb_IsReadFromItsSection()
        {
            var settings = DeskSettings.Read(Layers("""{ "Usb": { "AutoForward": true, "AdbPath": " C:sdk " } }"""), DeskSettings.Defaults, out var problems);

            settings.UsbAutoForward.Should().BeTrue();
            settings.AdbPath.Should().Be(@"C:sdk");
            problems.Should().BeEmpty();
            DeskSettings.Defaults.UsbAutoForward.Should().BeFalse("it starts the adb server, a program of its own");
        }

        [Fact]
        public void Usb_NotTrueOrFalse_KeepsTheFallback()
        {
            var settings = DeskSettings.Read(Layers("""{ "Usb": { "AutoForward": "yes" } }"""), DeskSettings.Defaults with { UsbAutoForward = true }, out var problems);

            settings.UsbAutoForward.Should().BeTrue();
            problems.Should().ContainSingle().Which.Should().Contain("Usb.AutoForward");
        }

        [Fact]
        public void Nothing_GivesTheFallback()
        {
            var settings = DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out var problems);

            settings.Should().Be(DeskSettings.Defaults);
            problems.Should().BeEmpty();
        }

        [Fact]
        public void ReadsEverySetting_LaterLayersWin()
        {
            var settings = DeskSettings.Read(Layers(
                """{ "Server": { "Port": 5267 }, "Demand": { "HttpLeaseSeconds": 10 } }""",
                """
                { "Server": { "Port": 6000 }, "LibreHardwareMonitor": { "DataUrl": "http://localhost:9000/data.json" },
                  "Demand": { "HttpLeaseSeconds": 2.5 } }
                """), DeskSettings.Defaults, out var problems);

            problems.Should().BeEmpty();
            settings.Port.Should().Be(6000);
            settings.LibreHardwareMonitorDataUrl.Should().Be(new Uri("http://localhost:9000/data.json"));
            settings.HttpLeaseSeconds.Should().Be(2.5);
        }

        [Fact]
        public void EmptyDataUrl_TurnsItOff()
        {
            var settings = DeskSettings.Read(Layers(
                """{ "LibreHardwareMonitor": { "DataUrl": "http://localhost:8085/data.json" } }""",
                """{ "LibreHardwareMonitor": { "DataUrl": "" } }"""), DeskSettings.Defaults, out var problems);

            problems.Should().BeEmpty();
            settings.LibreHardwareMonitorDataUrl.Should().BeNull();
        }

        [Fact]
        public void OldThresholdsSection_IsIgnored_WithoutProblems()
        {
            // Levels moved to the widgets of the dashboards; a settings.json from before still works.
            var settings = DeskSettings.Read(Layers("""
                { "Server": { "Port": 6000 },
                  "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95, "WarningColor": "rose" }, "cpu.temp": "off", "ram.usage": { "Warning": "a" } } }
                """), DeskSettings.Defaults, out var problems);

            problems.Should().BeEmpty();
            settings.Should().Be(DeskSettings.Defaults with { Port = 6000 });
        }

        [Fact]
        public void UnusableValues_AreReported_AndTheFallbackIsKept()
        {
            var fallback = DeskSettings.Defaults with { HttpLeaseSeconds = 12 };

            var settings = DeskSettings.Read(Layers("""
                { "Server": { "Port": 70000 }, "LibreHardwareMonitor": { "DataUrl": "ftp://x" },
                  "Demand": { "HttpLeaseSeconds": -1 } }
                """), fallback, out var problems);

            problems.Should().HaveCount(3);
            settings.Port.Should().Be(5267);
            settings.LibreHardwareMonitorDataUrl.Should().Be(DeskSettings.Defaults.LibreHardwareMonitorDataUrl);
            settings.HttpLeaseSeconds.Should().Be(12);
        }

        [Fact]
        public void SecurePort_IsReadFromTheServerSection_5268ByDefault()
        {
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).SecurePort.Should().Be(5268);
            DeskSettings.Read(Layers("""{ "Server": { "SecurePort": 6001 } }"""), DeskSettings.Defaults, out var problems).SecurePort.Should().Be(6001);
            problems.Should().BeEmpty();
        }

        [Theory]
        [InlineData("""{ "Server": { "Port": 6000, "SecurePort": 6000 } }""", 6001)]
        [InlineData("""{ "Server": { "Port": 5268 } }""", 5269)]
        [InlineData("""{ "Server": { "Port": 65535, "SecurePort": 65535 } }""", 65534)]
        public void SecurePort_TheSameAsPort_IsReported_AndMovedNextToIt(string json, int expected)
        {
            var settings = DeskSettings.Read(Layers(json), DeskSettings.Defaults, out var problems);

            settings.SecurePort.Should().Be(expected);
            problems.Should().ContainSingle().Which.Should().Contain("must differ from Server.Port");
        }

        [Fact]
        public void Browser_IsOffByDefault_AndReadAsTrueOrFalse()
        {
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).BrowserEnabled.Should().BeFalse();
            DeskSettings.Read(Layers("""{ "Browser": { "Enabled": true } }"""), DeskSettings.Defaults, out _).BrowserEnabled.Should().BeTrue();
            DeskSettings.Read(Layers("""{ "Browser": { "Enabled": "yes" } }"""), DeskSettings.Defaults, out var problems).BrowserEnabled.Should().BeFalse();
            problems.Should().ContainSingle().Which.Should().Contain("Browser.Enabled");
        }

        [Fact]
        public void DevHttp_IsOffByDefault_AndReadAsTrueOrFalse()
        {
            DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out _).DevHttp.Should().BeFalse();
            DeskSettings.Read(Layers("""{ "Server": { "DevHttp": true } }"""), DeskSettings.Defaults, out _).DevHttp.Should().BeTrue();
            DeskSettings.Read(Layers("""{ "Server": { "DevHttp": "yes" } }"""), DeskSettings.Defaults, out var problems).DevHttp.Should().BeFalse();
            problems.Should().ContainSingle().Which.Should().Contain("Server.DevHttp");
        }

        [Fact]
        public void AHugeLease_IsRefused_SoTheServerStillStarts()
        {
            // Past about 9.2e11 s, TimeSpan.FromSeconds throws while the server starts.
            var settings = DeskSettings.Read(Layers("""{ "Demand": { "HttpLeaseSeconds": 1e12 } }"""), DeskSettings.Defaults, out var problems);

            problems.Should().ContainSingle().Which.Should().Contain("at most 3600");
            settings.HttpLeaseSeconds.Should().Be(DeskSettings.Defaults.HttpLeaseSeconds);
        }
    }
}
