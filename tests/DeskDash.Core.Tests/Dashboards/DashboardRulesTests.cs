using System.Text;
using System.Text.Json;
using DeskDash.Core.Dashboards;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Dashboards
{
    public class DashboardRulesTests
    {
        [Fact]
        public void ExampleFromThePlan_IsValid()
        {
            var result = Read("""
                {
                  "id": "pc-monitoring", "name": "PC Monitoring", "profile": "phone-portrait", "columns": 2,
                  "pages": [
                    { "id": "pc", "name": "PC", "widgets": [
                      { "id": "cpu", "kind": "gauge", "title": "CPU", "bind": { "value": "cpu.usage" },
                        "position": { "row": 0, "column": 0, "rowSpan": 1, "columnSpan": 1 } },
                      { "id": "clock", "kind": "clock", "title": "Clock", "bind": {} } ] },
                    { "id": "audio", "name": "Audio", "widgets": [
                      { "id": "vol", "kind": "slider", "bind": { "value": "audio.volume", "set": "audio.setVolume" }, "config": { "step": 5 } },
                      { "id": "out", "kind": "select",
                        "bind": { "options": "audio.devices", "value": "audio.device", "set": "audio.setDefaultDevice" } } ] }
                  ]
                }
                """);

            result.Errors.Should().BeEmpty();
            var dashboard = result.Dashboard!;
            dashboard.Pages.Should().HaveCount(2);
            dashboard.Pages[0].Widgets[0].Position.Should().Be(new WidgetPosition { Row = 0, Column = 0 });
            dashboard.Pages[1].Widgets[0].Config!["step"]!.GetValue<int>().Should().Be(5);
        }

        [Fact]
        public void Defaults_FillWhatIsLeftOut()
        {
            var result = Read("""{ "id": "d", "name": "D", "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Errors.Should().BeEmpty();
            result.Dashboard!.Profile.Should().Be("phone-portrait");
            result.Dashboard.Style.Should().Be("basic");
            result.Dashboard.Columns.Should().Be(4);
            result.Dashboard.Rows.Should().Be(8);
            result.Dashboard.Pages[0].Widgets.Should().BeEmpty();
        }

        [Theory]
        [InlineData("phone-portrait", 4, 8)]
        [InlineData("phone-landscape", 8, 4)]
        public void Grid_ComesFromTheProfile(string profile, int columns, int rows)
        {
            var result = Read($$"""{ "id": "d", "name": "D", "profile": "{{profile}}", "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Dashboard!.Columns.Should().Be(columns);
            result.Dashboard.Rows.Should().Be(rows);
        }

        [Fact]
        public void Grid_GivenInTheFile_IsKept_AndAnUnknownProfileMustGiveOne()
        {
            Read("""{ "id": "d", "name": "D", "columns": 2, "pages": [ { "id": "p", "name": "P" } ] }""")
                .Dashboard!.Should().Match<Dashboard>(d => d.Columns == 2 && d.Rows == 8);
            Read("""{ "id": "d", "name": "D", "profile": "esp32-cyd", "columns": 4, "rows": 3, "pages": [ { "id": "p", "name": "P" } ] }""")
                .Errors.Should().BeEmpty();

            var missing = Read("""{ "id": "d", "name": "D", "profile": "esp32-cyd", "columns": 4, "pages": [ { "id": "p", "name": "P" } ] }""");
            missing.Errors.Should().ContainSingle().Which.Should().Contain("rows: left out, and profile 'esp32-cyd' has no default grid");
        }

        [Fact]
        public void WidgetsWithoutAPosition_MustFindAFreeCell()
        {
            var result = Read("""
                { "id": "d", "name": "D", "columns": 2, "rows": 2, "pages": [ { "id": "p", "name": "P", "widgets": [
                  { "id": "big", "kind": "value", "position": { "row": 0, "column": 0, "columnSpan": 2 } },
                  { "id": "a", "kind": "value" }, { "id": "b", "kind": "value" }, { "id": "c", "kind": "value" } ] } ] }
                """);

            result.Errors.Should().ContainSingle().Which.Should().Be(
                "pages[0]: widget 'c' has no position and no free cell is left on the page (2 × 2); place it, or move it to another page.");
        }

        [Fact]
        public void Widget_WithoutBind_GetsAnEmptyOne()
        {
            var result = Read(OnePage("""{ "id": "clock", "kind": "clock" }"""));

            result.Errors.Should().BeEmpty();
            result.Dashboard!.Pages[0].Widgets[0].Bind.Should().BeEmpty();
        }

        [Fact]
        public void HtmlWidget_NamesItsOwnSlots()
        {
            var result = Read(OnePage("""
                { "id": "mine", "kind": "html",
                  "bind": { "load": "cpu.usage", "temp": "cpu.temp", "mute": "audio.toggleMute" },
                  "config": { "src": "widgets/mine/index.html" } }
                """));

            result.Errors.Should().BeEmpty();
        }

        [Fact]
        public void CommentsAndTrailingCommas_AreAllowed()
        {
            var result = Read("""
                {
                  // edited by hand
                  "id": "d", "name": "D",
                  "pages": [ { "id": "p", "name": "P", }, ],
                }
                """);

            result.Errors.Should().BeEmpty();
        }

        [Fact]
        public void PageAndWidgetLimits()
        {
            var tooManyWidgets = string.Join(",", Enumerable.Range(0, DashboardRules.MaxWidgetsPerPage + 1).Select(i => $$"""{ "id": "w{{i}}", "kind": "value" }"""));
            var tooManyPages = string.Join(",", Enumerable.Range(0, DashboardRules.MaxPages + 1).Select(i => $$"""{ "id": "p{{i}}", "name": "P" }"""));

            Read(OnePage(tooManyWidgets)).Errors.Should().ContainSingle().Which.Should().Contain("11 widgets; at most 10");
            Read($$"""{ "id": "d", "name": "D", "pages": [ {{tooManyPages}} ] }""").Errors.Should().ContainSingle().Which.Should().Contain("16 pages; at most 15");
            Read("""{ "id": "d", "name": "D", "pages": [] }""").Errors.Should().ContainSingle().Which.Should().Contain("at least one page");
        }

        [Fact]
        public void WidgetIds_AreUniqueInTheWholeDashboard_PageIdsAmongPages()
        {
            var result = Read("""
                { "id": "d", "name": "D", "pages": [
                  { "id": "p", "name": "One", "widgets": [ { "id": "cpu", "kind": "value" } ] },
                  { "id": "p", "name": "Two", "widgets": [ { "id": "cpu", "kind": "gauge" } ] } ] }
                """);

            result.Dashboard.Should().BeNull();
            result.Errors.Should().HaveCount(2);
            result.Errors.Should().Contain(e => e.StartsWith("pages[1].id") && e.Contains("used by another page"));
            result.Errors.Should().Contain(e => e.StartsWith("pages[1].widgets[0].id") && e.Contains("used by another widget"));
        }

        [Theory]
        [InlineData("""{ "value": "CPU Usage" }""", "bind 'value' must be a data key")]
        [InlineData("""{ "value": "audio.setVolume" }""", "bind 'value' must be a data key")] // an action where data belongs
        [InlineData("""{ "options": "audio.*" }""", "bind 'options' must be a data key")]
        [InlineData("""{ "detail1": "audio.setVolume" }""", "bind 'detail1' must be a data key")]
        [InlineData("""{ "set": "set volume" }""", "bind 'set' must be an action id")]
        [InlineData("""{ "load": "" }""", "bind 'load' must be a data key or an action id")]
        [InlineData("""{ "my slot": "cpu.usage" }""", "bind slot 'my slot' is not a valid name")]
        [InlineData("""{ "value": null }""", "bind 'value' must be a data key")]
        public void Bind_IsChecked(string bind, string error)
        {
            var result = Read(OnePage($$"""{ "id": "w", "kind": "value", "bind": {{bind}} }"""));

            result.Errors.Should().ContainSingle().Which.Should().Contain(error).And.StartWith("pages[0].widgets[0] 'w'");
        }

        [Theory]
        [InlineData("""{ "row": 0, "column": 4 }""", "reaches column 4, but the dashboard has 4 columns")]
        [InlineData("""{ "row": 0, "column": 3, "columnSpan": 2 }""", "reaches column 4")]
        [InlineData("""{ "row": -1, "column": 0 }""", "row and column of 0 or more")]
        [InlineData("""{ "row": 0, "column": 0, "rowSpan": 0 }""", "spans of 1 or more")]
        [InlineData("""{ "row": 7, "column": 0, "rowSpan": 2 }""", "reaches row 8, but the dashboard has 8 rows")]
        public void Position_StaysInTheGrid(string position, string error)
        {
            var result = Read(OnePage($$"""{ "id": "w", "kind": "value", "position": {{position}} }"""));

            result.Errors.Should().ContainSingle().Which.Should().Contain(error);
        }

        [Fact]
        public void Widgets_DoNotCoverTheSameCell()
        {
            var result = Read(OnePage("""
                { "id": "wide", "kind": "value", "position": { "row": 1, "column": 0, "columnSpan": 2 } },
                { "id": "small", "kind": "value", "position": { "row": 1, "column": 1 } },
                { "id": "free", "kind": "value" }
                """));

            result.Errors.Should().ContainSingle().Which.Should().Be("pages[0]: widgets 'wide' and 'small' both cover row 1, column 1.");
        }

        [Fact]
        public void Style_IsKept_AlsoOneTheServerDoesNotKnow()
        {
            Read("""{ "id": "d", "name": "D", "style": "neon", "pages": [ { "id": "p", "name": "P" } ] }""").Dashboard!.Style.Should().Be("neon");
            Read("""{ "id": "d", "name": "D", "style": "paper", "pages": [ { "id": "p", "name": "P" } ] }""").Dashboard!.Style.Should().Be("paper");
        }

        [Theory]
        [InlineData(false)]
        [InlineData(true)]
        public void HideTopBar_IsKept_AndWrittenOnlyWhenSet(bool hide)
        {
            var result = Read($$"""{ "id": "d", "name": "D", "hideTopBar": {{(hide ? "true" : "false")}}, "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Errors.Should().BeEmpty();
            result.Dashboard!.HideTopBar.Should().Be(hide);
            System.Text.Json.JsonSerializer.Serialize(result.Dashboard, DashboardJson.Options).Contains("hideTopBar").Should().Be(hide);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(20)]
        public void CoveredBottom_IsKept_AndWrittenOnlyWhenSet(int percent)
        {
            var result = Read($$"""{ "id": "d", "name": "D", "coveredBottom": {{percent}}, "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Errors.Should().BeEmpty();
            result.Dashboard!.CoveredBottom.Should().Be(percent);
            System.Text.Json.JsonSerializer.Serialize(result.Dashboard, DashboardJson.Options).Contains("coveredBottom").Should().Be(percent > 0);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(21)]
        public void CoveredBottom_OutOfRange_IsAnError(int percent)
        {
            Read($$"""{ "id": "d", "name": "D", "coveredBottom": {{percent}}, "pages": [ { "id": "p", "name": "P" } ] }""")
                .Errors.Should().ContainSingle().Which.Should().Be($"coveredBottom: {percent} is out of range 0–20 (percent of the screen's height).");
        }

        [Fact]
        public void CoveredSides_AreKept_AndLeftOutWhenNotGiven()
        {
            var part = Read("""{ "id": "d", "name": "D", "coveredBottom": 10, "coveredFrom": 30, "coveredTo": 70, "pages": [ { "id": "p", "name": "P" } ] }""");
            var whole = Read("""{ "id": "d", "name": "D", "coveredBottom": 10, "pages": [ { "id": "p", "name": "P" } ] }""");

            part.Errors.Should().BeEmpty();
            (part.Dashboard!.CoveredFrom, part.Dashboard.CoveredTo).Should().Be((30, 70));
            System.Text.Json.JsonSerializer.Serialize(whole.Dashboard, DashboardJson.Options).Should().NotContain("coveredFrom").And.NotContain("coveredTo").And.NotContain("coveredAlso");
        }

        [Theory]
        [InlineData("\"coveredFrom\": -1")]
        [InlineData("\"coveredTo\": 101")]
        [InlineData("\"coveredFrom\": 100")]
        [InlineData("\"coveredFrom\": 60, \"coveredTo\": 60")]
        public void CoveredSides_OutOfRangeOrOrder_AreAnError(string sides)
        {
            Read($$"""{ "id": "d", "name": "D", "coveredBottom": 10, {{sides}}, "pages": [ { "id": "p", "name": "P" } ] }""")
                .Errors.Should().ContainSingle().Which.Should().StartWith("coveredFrom, coveredTo: ");
        }

        [Fact]
        public void CoveredAlso_IsKept()
        {
            var result = Read("""{ "id": "d", "name": "D", "coveredBottom": 3, "coveredTo": 3, "coveredAlso": [ { "from": 97, "to": 100 } ], "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Errors.Should().BeEmpty();
            result.Dashboard!.CoveredAlso.Should().Equal(new CoveredPlace { From = 97, To = 100 });
        }

        [Theory]
        [InlineData("""{ "from": 50, "to": 40 }""", "coveredAlso[0]: 50–40 is not a part of the screen's width (percent, 0–100, from below to).")]
        [InlineData("null", "coveredAlso[0]: is null.")]
        [InlineData("""{ "from": 1, "to": 2 }, { "from": 3, "to": 4 }, { "from": 5, "to": 6 }, { "from": 7, "to": 8 }""", "coveredAlso: 4 places; at most 3 are allowed.")]
        public void CoveredAlso_ThatIsWrong_IsAnError(string places, string error)
        {
            Read("""{ "id": "d", "name": "D", "coveredBottom": 3, "coveredAlso": [ PLACES ], "pages": [ { "id": "p", "name": "P" } ] }""".Replace("PLACES", places))
                .Errors.Should().ContainSingle().Which.Should().Be(error);
        }

        [Fact]
        public void Head_IsKept_WithConfig_AndKindsTheServerDoesNotKnow()
        {
            var result = Read("""{ "id": "d", "name": "D", "head": [ { "kind": "clock", "config": { "format": "12h" } }, { "kind": "wifi" } ], "pages": [ { "id": "p", "name": "P" } ] }""");

            result.Errors.Should().BeEmpty();
            result.Dashboard!.Head!.Select(h => h.Kind).Should().Equal("clock", "wifi");
            result.Dashboard.Head![0].Config!["format"]!.GetValue<string>().Should().Be("12h");
        }

        [Fact]
        public void Head_ObjectForm_IsRefused()
        {
            Read("""{ "id": "d", "name": "D", "head": { "kind": "battery" }, "pages": [ { "id": "p", "name": "P" } ] }""")
                .Errors.Should().NotBeEmpty();
        }

        [Fact]
        public void Head_LeftOut_IsNull_AndNotWritten()
        {
            var dashboard = Read("""{ "id": "d", "name": "D", "pages": [ { "id": "p", "name": "P" } ] }""").Dashboard!;
            dashboard.Head.Should().BeNull();
            JsonSerializer.Serialize(dashboard, DashboardJson.Options).Should().NotContain("head");
        }

        [Theory]
        [InlineData("""{ "id": "PC", "name": "D", "pages": [ { "id": "p", "name": "P" } ] }""", "id: 'PC' is not a valid id")]
        [InlineData("""{ "id": "d", "name": " ", "pages": [ { "id": "p", "name": "P" } ] }""", "name: must not be empty")]
        [InlineData("""{ "id": "d", "name": "D", "columns": 13, "pages": [ { "id": "p", "name": "P" } ] }""", "columns: 13 is out of range 1–12")]
        [InlineData("""{ "id": "d", "name": "D", "rows": -1, "pages": [ { "id": "p", "name": "P" } ] }""", "rows: -1 is out of range 1–12")]
        [InlineData("""{ "id": "d", "name": "D", "profile": "Phone Portrait", "pages": [ { "id": "p", "name": "P" } ] }""", "profile:")]
        [InlineData("""{ "id": "d", "name": "D", "style": "Neon!", "pages": [ { "id": "p", "name": "P" } ] }""", "style: 'Neon!' is not a valid style name")]
        [InlineData("""{ "id": "d", "name": "D", "head": [ { "kind": "Clock!" } ], "pages": [ { "id": "p", "name": "P" } ] }""", "head[0].kind: 'Clock!' is not a valid kind name")]
        [InlineData("""{ "id": "d", "name": "D", "head": [ { "kind": "clock" }, { "kind": "clock" }, { "kind": "clock" }, { "kind": "clock" }, { "kind": "clock" } ], "pages": [ { "id": "p", "name": "P" } ] }""", "head: 5 mini widgets; at most 4 are allowed.")]
        [InlineData("""{ "id": "d", "name": "D", "head": [ null ], "pages": [ { "id": "p", "name": "P" } ] }""", "head[0]: is null.")]
        [InlineData("""{ "id": "d", "name": "D", "pages": [ { "id": "p", "name": "P", "widgets": [ { "id": "w", "kind": "Gauge" } ] } ] }""", "kind 'Gauge'")]
        [InlineData("""{ "id": "d", "name": "D", "pages": [ null ] }""", "pages[0]: is null")]
        public void Fields_AreChecked(string json, string error)
        {
            Read(json).Errors.Should().ContainSingle().Which.Should().Contain(error);
        }

        [Theory]
        [InlineData("""{ "id": "d", "pages": [] }""", "name")] // missing required property
        [InlineData("""{ "id": "d", "name": null, "pages": [] }""", "name")]
        [InlineData("""{ "id": "d", "name": "D", "colums": 3, "pages": [] }""", "colums")] // a typo is not ignored
        [InlineData("""{ "id": "d", "name": "D", "pages": [ { "id": "p", "name": "P", "widgets": [ { "id": "w", "kind": "value", "config": 5 } ] } ] }""", "config")]
        [InlineData("""{ "id": "d", """, "LineNumber")] // cut off
        public void BrokenJson_IsAnErrorWithItsPlace(string json, string mentioned)
        {
            var result = Read(json);

            result.Dashboard.Should().BeNull();
            result.Errors.Should().ContainSingle().Which.Should().Contain(mentioned);
        }

        [Fact]
        public void MissingRequiredProperty_SaysWhere()
        {
            var result = Read("""
                { "id": "d", "name": "D", "pages": [
                  { "id": "a", "name": "A" },
                  { "id": "b" } ] }
                """);

            result.Errors.Should().ContainSingle().Which.Should().Contain("'name'").And.Contain("$.pages[1]");
        }

        private static DashboardReadResult Read(string json) => DashboardJson.Read(Encoding.UTF8.GetBytes(json));

        private static string OnePage(string widgets) =>
            $$"""{ "id": "d", "name": "D", "pages": [ { "id": "p", "name": "P", "widgets": [ {{widgets}} ] } ] }""";
    }
}
