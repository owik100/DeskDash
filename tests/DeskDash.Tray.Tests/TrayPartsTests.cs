using FluentAssertions;
using Xunit;

namespace DeskDash.Tray.Tests
{
    public sealed class TrayPartsTests : IDisposable
    {
        private readonly TempFolder _folder = new();

        public void Dispose() => _folder.Dispose();

        [Fact]
        public void Autostart_AddsAndRemovesTheTray_InTheRunKey()
        {
            var key = new FakeRunKey();
            var autostart = new Autostart(key, "\"C:\\DeskDash\\DeskDash.Tray.exe\"");

            autostart.Supported.Should().BeTrue();
            autostart.IsOn.Should().BeFalse();

            autostart.Set(true);
            key.Values.Should().Equal(new Dictionary<string, string> { ["DeskDash"] = "\"C:\\DeskDash\\DeskDash.Tray.exe\"" });
            autostart.IsOn.Should().BeTrue();

            autostart.Set(false);
            key.Values.Should().BeEmpty();
        }

        [Fact]
        public void Autostart_ForACopyElsewhere_IsOff_AndIsReplaced()
        {
            var key = new FakeRunKey();
            key.Values["DeskDash"] = "\"D:\\Old\\DeskDash.Tray.exe\"";
            var autostart = new Autostart(key, "\"C:\\DeskDash\\DeskDash.Tray.exe\"");

            autostart.IsOn.Should().BeFalse();
            autostart.Set(true);
            key.Values["DeskDash"].Should().Be("\"C:\\DeskDash\\DeskDash.Tray.exe\"");
        }

        [Fact]
        public void Autostart_WithoutARunKey_IsNotOffered()
        {
            var autostart = new Autostart(null, "tray");

            autostart.Supported.Should().BeFalse();
            autostart.IsOn.Should().BeFalse();
            autostart.Set(true);
        }

        [Fact]
        public void TheAutostartCommand_KeepsAGivenDataFolder()
        {
            Autostart.CommandFor(@"C:\DeskDash\DeskDash.Tray.exe", new TrayOptions(@"C:\Data", false, null))
                .Should().Be("\"C:\\DeskDash\\DeskDash.Tray.exe\"");
            Autostart.CommandFor(@"C:\DeskDash\DeskDash.Tray.exe", new TrayOptions(@"D:\My Data", true, null))
                .Should().Be("\"C:\\DeskDash\\DeskDash.Tray.exe\" --datadir \"D:\\My Data\"");
        }

        [Fact]
        public void Options_TakeTheServerAndTheDataFolder()
        {
            var options = TrayOptions.Parse(["--server", @"D:\s\DeskDash.Server.exe", "--DATADIR", @"D:\data"], _folder.Path);

            options.ServerExe.Should().Be(@"D:\s\DeskDash.Server.exe");
            options.DataDirectory.Should().Be(@"D:\data");
            options.DataDirectoryGiven.Should().BeTrue();
            options.RunningFile.Should().Be(@"D:\data\running.json");
            options.AdminKeyFile.Should().Be(@"D:\data\admin.key");
            options.LogsDirectory.Should().Be(@"D:\data\logs");
        }

        [Fact]
        public void Options_Default_ToTheServersDataFolder()
        {
            var options = TrayOptions.Parse([], _folder.Path);

            options.DataDirectory.Should().Be(DeskDash.Core.Runtime.DataFolder.Default());
            options.DataDirectoryGiven.Should().BeFalse();
        }

        [Fact]
        public void TheServer_IsFoundNextToTheTray()
        {
            var exe = _folder.File(ServerLocator.ExeName);

            ServerLocator.Find(_folder.Path).Should().Be(exe);
        }

        [Fact]
        public void WhileDeveloping_TheServersBuildOfTheSameConfiguration_IsFound()
        {
            _folder.File("DeskDash.slnx");
            var debug = _folder.File($"src/DeskDash.Server/bin/Debug/net10.0-windows10.0.19041.0/{ServerLocator.ExeName}");
            _folder.File($"src/DeskDash.Server/bin/Release/net10.0-windows10.0.19041.0/{ServerLocator.ExeName}");
            var tray = Path.Combine(_folder.Path, "src", "DeskDash.Tray", "bin", "Debug", "net10.0");
            Directory.CreateDirectory(tray);

            ServerLocator.Find(tray).Should().Be(Path.GetFullPath(debug));
        }

        [Fact]
        public void TheServer_RunsFromItsFolder_OrForABuildInTheRepository_FromItsProjectFolder()
        {
            var installed = _folder.File($"app/{ServerLocator.ExeName}");
            ServerLocator.WorkingDirectoryFor(installed).Should().Be(Path.Combine(_folder.Path, "app"));

            _folder.File("src/DeskDash.Server/DeskDash.Server.csproj");
            var built = _folder.File($"src/DeskDash.Server/bin/Debug/net10.0-windows10.0.19041.0/{ServerLocator.ExeName}");
            ServerLocator.WorkingDirectoryFor(built).Should().Be(Path.Combine(_folder.Path, "src", "DeskDash.Server"));
        }

        [Fact]
        public void NoServer_IsNull()
        {
            ServerLocator.Find(_folder.Path).Should().BeNull();
        }

        [Theory]
        [InlineData(ServerState.Starting, false, null, "DeskDash: starting…")]
        [InlineData(ServerState.Stopped, false, null, "DeskDash: stopped")]
        [InlineData(ServerState.Running, true, 1, "DeskDash: running on port 5267 · 1 device")]
        [InlineData(ServerState.Running, true, 3, "DeskDash: running on port 5267 · 3 devices")]
        [InlineData(ServerState.Running, false, 0, "DeskDash: running on port 5267 · 0 devices (started elsewhere)")]
        [InlineData(ServerState.Running, true, null, "DeskDash: running on port 5267")]
        public void TheStatusLine(ServerState state, bool ours, int? devices, string expected)
        {
            TrayText.Status(new ServerView(state, ours, state == ServerState.Running ? 5267 : null, "1.0.0", devices)).Should().Be(expected);
        }

        [Theory]
        [InlineData(ServerState.Running, null, "running")]
        [InlineData(ServerState.Running, "Not answering at http://localhost:5267.", "busy")]
        [InlineData(ServerState.Starting, null, "busy")]
        [InlineData(ServerState.Stopping, null, "busy")]
        [InlineData(ServerState.Stopped, null, "stopped")]
        [InlineData(ServerState.Stopped, "The server stopped (exit code 1).", "stopped")]
        public void TheIconsDot(ServerState state, string? problem, string expected)
        {
            TrayText.Icon(new ServerView(state, Problem: problem)).Should().Be(expected);
        }

        [Fact]
        public void EveryDot_HasItsIcon_InTheApp()
        {
            // Avalonia puts the resources in one block, with their paths in its index.
            using var stream = typeof(App).Assembly.GetManifestResourceStream("!AvaloniaResources");
            stream.Should().NotBeNull();
            using var reader = new StreamReader(stream!, System.Text.Encoding.UTF8);
            var block = reader.ReadToEnd();
            foreach (var name in new[] { "running", "busy", "stopped" })
            {
                block.Should().Contain($"/Assets/tray-{name}.ico", name);
            }
        }

        [Fact]
        public void TheTooltip_AddsTheProblem_AndStaysShort()
        {
            TrayText.Tooltip(new ServerView(ServerState.Stopped, Problem: "The server stopped (exit code 1)."))
                .Should().Be("DeskDash: stopped\nThe server stopped (exit code 1).");
            TrayText.Tooltip(new ServerView(ServerState.Stopped, Problem: new string('x', 300))).Length.Should().Be(120);
        }

        [Fact]
        public void TheMutex_IsPerDataFolder()
        {
            Program.MutexName(new TrayOptions(@"C:\A", false, null)).Should().Be(Program.MutexName(new TrayOptions(@"c:\a", false, null)));
            Program.MutexName(new TrayOptions(@"C:\A", false, null)).Should().NotBe(Program.MutexName(new TrayOptions(@"C:\B", false, null)));
            Program.MutexName(new TrayOptions(@"C:\A", false, null)).Should().StartWith("Local\\DeskDash.Tray.");
        }
    }
}
