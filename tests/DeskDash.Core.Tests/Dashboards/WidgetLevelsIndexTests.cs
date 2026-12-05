using System.Text.Json.Nodes;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Data;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Dashboards
{
    public class WidgetLevelsIndexTests
    {
        private static DashboardWidget Widget(string id, string? key, string? config) => new()
        {
            Id = id,
            Kind = "gauge",
            Bind = key is null ? new Dictionary<string, string>() : new Dictionary<string, string> { ["value"] = key },
            Config = config is null ? null : JsonNode.Parse(config)!.AsObject(),
        };

        private static Dashboard Dashboard(string id, params DashboardWidget[][] pages) => new()
        {
            Id = id,
            Name = id,
            Pages = [.. pages.Select((widgets, i) => new DashboardPage { Id = $"p{i}", Name = $"Page {i}", Widgets = widgets })],
        };

        [Fact]
        public void CollectsTheLevelsOfEveryWidget_PerKey_AcrossPagesAndDashboards()
        {
            var index = WidgetLevelsIndex.From(
            [
                Dashboard("pc",
                    [Widget("cpu", "cpu.usage", """{ "warning": 80, "critical": 95 }""")],
                    [Widget("ram", "ram.usage", """{ "warning": 85, "critical": 95, "accent": "#2dd4bf" }""")]),
                Dashboard("big", [Widget("cpu", "cpu.usage", """{ "warning": 50 }""")]),
            ]);

            index.Keys.Should().BeEquivalentTo(["cpu.usage", "ram.usage"]);
            index["cpu.usage"].Should().Equal(new WidgetLevels("pc/cpu", 80, 95), new WidgetLevels("big/cpu", 50, null));
            index["ram.usage"].Should().Equal(new WidgetLevels("pc/ram", 85, 95));
        }

        [Fact]
        public void SkipsWidgetsWithoutAValueBindOrWithoutAnyLevel()
        {
            var index = WidgetLevelsIndex.From(
            [
                Dashboard("pc",
                [
                    Widget("clock", null, """{ "warning": 80 }"""),
                    Widget("plain", "cpu.usage", null),
                    Widget("styled", "cpu.usage", """{ "step": 5 }"""),
                    Widget("critical-only", "gpu.0.usage", """{ "critical": 98 }"""),
                ]),
            ]);

            index.Keys.Should().Equal("gpu.0.usage");
            index["gpu.0.usage"].Should().Equal(new WidgetLevels("pc/critical-only", null, 98));
        }

        [Fact]
        public void LevelsThatAreNotNumbers_CountAsNotSet()
        {
            var index = WidgetLevelsIndex.From(
            [
                Dashboard("pc",
                [
                    Widget("text", "cpu.usage", """{ "warning": "80", "critical": 95 }"""),
                    Widget("junk", "ram.usage", """{ "warning": null, "critical": { "v": 1 } }"""),
                    Widget("bool", "gpu.0.usage", """{ "warning": true, "critical": [90] }"""),
                ]),
            ]);

            index.Keys.Should().Equal("cpu.usage");
            index["cpu.usage"].Should().Equal(new WidgetLevels("pc/text", null, 95));
        }

        [Fact]
        public void NoDashboards_NoLevels()
        {
            WidgetLevelsIndex.From([]).Should().BeEmpty();
        }

        [Fact]
        public void Reference_IsDashboardSlashWidget()
        {
            WidgetLevelsIndex.Reference("pc-monitoring", "cpu-usage").Should().Be("pc-monitoring/cpu-usage");
        }
    }
}
