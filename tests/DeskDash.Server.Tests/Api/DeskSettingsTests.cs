using System.Text;
using DeskDash.Core.Data;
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
        public void Nothing_GivesTheFallback()
        {
            var settings = DeskSettings.Read(Layers("{}"), DeskSettings.Defaults, out var problems);

            settings.SameAs(DeskSettings.Defaults).Should().BeTrue();
            problems.Should().BeEmpty();
        }

        [Fact]
        public void ReadsEverySetting_LaterLayersWin()
        {
            var settings = DeskSettings.Read(Layers(
                """{ "Server": { "Port": 5267 }, "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95 } } }""",
                """
                { "Server": { "Port": 6000 }, "LibreHardwareMonitor": { "DataUrl": "http://localhost:9000/data.json" },
                  "Demand": { "HttpLeaseSeconds": 2.5 }, "Thresholds": { "cpu.usage": { "Warning": 70 }, "gpu.0.temp": { "Warning": 75, "Critical": 85 } } }
                """), DeskSettings.Defaults, out var problems);

            problems.Should().BeEmpty();
            settings.Port.Should().Be(6000);
            settings.LibreHardwareMonitorDataUrl.Should().Be(new Uri("http://localhost:9000/data.json"));
            settings.HttpLeaseSeconds.Should().Be(2.5);
            settings.Thresholds.Should().BeEquivalentTo(new Dictionary<string, Threshold>
            {
                ["cpu.usage"] = new(70, 95),
                ["gpu.0.temp"] = new(75, 85),
            });
        }

        [Fact]
        public void Thresholds_ReadColorsAndBlink_AndABadOneIsLeftOut()
        {
            var settings = DeskSettings.Read(Layers(
                """{ "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95 }, "cpu.temp": { "Warning": 80, "Critical": 95 } } }""",
                """
                { "Thresholds": {
                    "cpu.usage": { "WarningColor": "#f59e0b", "CriticalColor": "rose", "Blink": false },
                    "cpu.temp": { "WarningColor": "dark orange", "Blink": "often" } } }
                """), DeskSettings.Defaults, out var problems);

            settings.Thresholds["cpu.usage"].Should().Be(new Threshold(80, 95, "#f59e0b", "rose", Blink: false));
            settings.Thresholds["cpu.temp"].Should().Be(new Threshold(80, 95), "a bad color or blink falls back, the levels stay");
            problems.Should().HaveCount(2);
            problems[0].Should().Contain("Thresholds.cpu.temp.WarningColor must be a palette name");
            problems[1].Should().Contain("Thresholds.cpu.temp.Blink must be true or false");
        }

        [Theory]
        [InlineData("#abc", true)]
        [InlineData("#AABBCC", true)]
        [InlineData("#aabbcc80", true)]
        [InlineData("rose", true)]
        [InlineData("#abcd", false)]
        [InlineData("Rose", false)]
        [InlineData("dark orange", false)]
        [InlineData("", false)]
        public void ThresholdColors(string text, bool valid)
        {
            Threshold.IsColor(text).Should().Be(valid);
        }

        [Fact]
        public void ThresholdOff_RemovesADefault_AndEmptyDataUrlTurnsItOff()
        {
            var settings = DeskSettings.Read(Layers(
                """{ "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95 }, "cpu.temp": { "Warning": 80, "Critical": 95 } } }""",
                """{ "Thresholds": { "cpu.temp": "OFF" }, "LibreHardwareMonitor": { "DataUrl": "" } }"""), DeskSettings.Defaults, out var problems);

            problems.Should().BeEmpty();
            settings.Thresholds.Keys.Should().Equal("cpu.usage");
            settings.LibreHardwareMonitorDataUrl.Should().BeNull();
        }

        [Fact]
        public void UnusableValues_AreReported_AndTheFallbackIsKept()
        {
            var fallback = DeskSettings.Defaults with
            {
                Thresholds = new Dictionary<string, Threshold> { ["cpu.usage"] = new(80, 95) },
            };

            var settings = DeskSettings.Read(Layers("""
                { "Server": { "Port": 70000 }, "LibreHardwareMonitor": { "DataUrl": "ftp://x" },
                  "Demand": { "HttpLeaseSeconds": -1 }, "Thresholds": { "cpu.usage": { "Warning": 99, "Critical": 1 }, "ram.usage": { "Warning": "a" }, "gpu.0.temp": "hot" } }
                """), fallback, out var problems);

            problems.Should().HaveCount(6);
            settings.Port.Should().Be(5267);
            settings.LibreHardwareMonitorDataUrl.Should().Be(DeskSettings.Defaults.LibreHardwareMonitorDataUrl);
            settings.HttpLeaseSeconds.Should().Be(30);
            settings.Thresholds.Should().ContainKey("cpu.usage").WhoseValue.Should().Be(new Threshold(80, 95));
            settings.Thresholds.Should().NotContainKey("ram.usage");
        }
    }
}
