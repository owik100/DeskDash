using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>What DeskDash writes in Claude Code's settings and what it leaves alone, in a folder of the tests' own.</summary>
    public sealed class ClaudeCodeHookTests : IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("deskdash-claude-").FullName;
        private readonly ClaudeCodeHook _hook;

        public ClaudeCodeHookTests() => _hook = new ClaudeCodeHook(_folder);

        public void Dispose() => Directory.Delete(_folder, recursive: true);

        private JsonNode Settings => JsonNode.Parse(File.ReadAllText(_hook.Path))!;

        [Fact]
        public void WithoutAFile_ItIsMade_AndTurningOffLeavesItEmpty()
        {
            _hook.State(5267).Should().Be(AgentHookState.Off);
            _hook.TurnOff();
            File.Exists(_hook.Path).Should().BeFalse("there was nothing to take out");

            _hook.TurnOn(5267);
            _hook.State(5267).Should().Be(AgentHookState.On);
            var entry = Settings["hooks"]!["PermissionRequest"]![0]!;
            entry["matcher"]!.GetValue<string>().Should().Be("*");
            entry["hooks"]![0]!["args"]![3]!.GetValue<string>().Should().Contain("http://127.0.0.1:5267/api/hooks/claude").And.EndWith("exit /b 0").And.NotContain("\"");

            _hook.TurnOff();
            _hook.State(5267).Should().Be(AgentHookState.Off);
            Settings.ToJsonString().Should().Be("{}");
        }

        [Fact]
        public void TheRestOfTheFile_Stays_AndTheLastOneIsKept()
        {
            const string before = """
                {
                  "model": "zażółć <b> & 'x'",
                  "hooks": {
                    "Stop": [{ "hooks": [{ "type": "command", "command": "mine.sh" }] }],
                    "PermissionRequest": [{ "matcher": "Bash", "hooks": [{ "type": "http", "url": "http://127.0.0.1:9/other" }] }]
                  },
                  "permissions": { "allow": ["Bash(ls)"] }
                }
                """;
            File.WriteAllText(_hook.Path, before);

            _hook.TurnOn(5267);
            File.ReadAllText(_hook.BackupPath).Should().Be(before);
            File.ReadAllText(_hook.Path).Should().Contain("zażółć <b> & 'x'");
            Settings["hooks"]!["PermissionRequest"]!.AsArray().Should().HaveCount(2);

            _hook.TurnOn(5267);
            Settings["hooks"]!["PermissionRequest"]!.AsArray().Should().HaveCount(2, "it is there once");

            _hook.TurnOff();
            JsonNode.DeepEquals(Settings, JsonNode.Parse(before)).Should().BeTrue();
            Directory.GetFiles(_folder).Should().HaveCount(2, "no file of the way is left");
        }

        [Fact]
        public void AnotherPort_NeedsItTurnedOnAgain_AndSoTheProgramsOwnSwitchIsSeen()
        {
            _hook.TurnOn(5267);
            _hook.State(5300).Should().Be(AgentHookState.Outdated);
            _hook.TurnOn(5300);
            _hook.State(5300).Should().Be(AgentHookState.On);

            var settings = Settings;
            settings["hooks"]!["PermissionRequest"]![0]!["matcher"] = "AskUserQuestion";
            File.WriteAllText(_hook.Path, settings.ToJsonString());
            _hook.State(5300).Should().Be(AgentHookState.Outdated, "it brings only the questions");
            _hook.TurnOn(5300);
            Settings["hooks"]!["PermissionRequest"]!.AsArray().Should().ContainSingle();

            settings = Settings;
            settings["disableAllHooks"] = true;
            File.WriteAllText(_hook.Path, settings.ToJsonString());
            _hook.State(5300).Should().Be(AgentHookState.Blocked);
        }

        [Theory]
        [InlineData("{ \"model\": ")]
        [InlineData("[]")]
        [InlineData("{ \"hooks\": [] }")]
        [InlineData("{ \"hooks\": { \"PermissionRequest\": {} } }")]
        [InlineData("{ \"hooks\": {}, \"hooks\": {} }")]
        public void AFileItDoesNotUnderstand_StaysAsItIs(string text)
        {
            File.WriteAllText(_hook.Path, text);
            _hook.Invoking(h => h.TurnOn(5267)).Should().Throw<IOException>().WithMessage("*left them as they are*");
            File.ReadAllText(_hook.Path).Should().Be(text);
        }

        [Fact]
        public void WithoutClaudeCode_NothingIsMade()
        {
            var hook = new ClaudeCodeHook(Path.Combine(_folder, "none"));
            hook.State(5267).Should().Be(AgentHookState.NotInstalled);
            hook.Invoking(h => h.TurnOn(5267)).Should().Throw<IOException>();
            Directory.Exists(Path.Combine(_folder, "none")).Should().BeFalse();
        }
    }
}
