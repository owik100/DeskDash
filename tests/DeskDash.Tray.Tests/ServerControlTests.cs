using DeskDash.Core.Runtime;
using FluentAssertions;
using Xunit;

namespace DeskDash.Tray.Tests
{
    public sealed class ServerControlTests : IDisposable
    {
        private readonly TempFolder _folder = new();
        private readonly FakeProcesses _processes = new();
        private readonly FakeApi _api = new();
        private readonly ManualClock _clock = new();
        private readonly ServerControl _control;
        private readonly string _exe;

        public ServerControlTests()
        {
            _exe = _folder.File("app/DeskDash.Server.exe");
            _control = new ServerControl(new TrayOptions(_folder.Path, false, _exe), _processes, _api, _clock);
        }

        public void Dispose()
        {
            _control.Dispose();
            _folder.Dispose();
        }

        private CancellationToken Ct => TestContext.Current.CancellationToken;

        /// <summary>What the server writes once it listens.</summary>
        private void Announce(int processId, int port = 5267) =>
            new RunningServer(processId, port, [$"http://0.0.0.0:{port}"], "1.0.0", _clock.Now).Write(DataFolder.Running(_folder.Path));

        [Fact]
        public async Task Start_StartsTheServer_InTheDataFolder_ThenItRuns()
        {
            var views = new List<ServerView>();
            _control.Changed += views.Add;

            await _control.StartAsync(Ct);

            var started = _processes.Started.Should().ContainSingle().Subject;
            started.Exe.Should().Be(_exe);
            started.Args.Should().Equal("--DataDir", _folder.Path, "--ParentProcessId", Environment.ProcessId.ToString());
            started.WorkingDirectory.Should().Be(Path.GetDirectoryName(_exe));
            _control.View.Should().Be(new ServerView(ServerState.Starting, Ours: true));
            _control.CanStart.Should().BeFalse();

            Announce(_processes.Children[0].Id);
            await _control.RefreshAsync(Ct);

            _control.View.Should().Be(new ServerView(ServerState.Running, true, 5267, "1.0.0", 1));
            _control.CanStop.Should().BeTrue();
            views.Select(v => v.State).Should().Equal(ServerState.Starting, ServerState.Running);
        }

        [Fact]
        public async Task AServerStartedElsewhere_IsShown_NotStartedAgain_NorStopped()
        {
            _processes.Alive.Add(42);
            Announce(42, port: 5270);

            await _control.StartAsync(Ct);
            await _control.StopAsync(Ct);
            await _control.RestartAsync(Ct);

            _processes.Started.Should().BeEmpty();
            _api.StopRequests.Should().BeEmpty();
            _control.View.Should().Be(new ServerView(ServerState.Running, false, 5270, "1.0.0", 1));
            _control.CanStop.Should().BeFalse();
        }

        [Fact]
        public async Task ARunningFileLeftByACrash_MeansStopped()
        {
            Announce(42);

            await _control.RefreshAsync(Ct);

            _control.View.State.Should().Be(ServerState.Stopped);
            _control.CanStart.Should().BeTrue();
        }

        [Fact]
        public async Task Stop_AsksTheServer_AndWaitsForItToExit()
        {
            await _control.StartAsync(Ct);
            var child = _processes.Children[0];
            Announce(child.Id);
            await _control.RefreshAsync(Ct);
            _api.OnStop = () =>
            {
                child.HasExited = true;
                _processes.Alive.Remove(child.Id);
            };

            await _control.StopAsync(Ct);

            _api.StopRequests.Should().Equal(5267);
            child.Killed.Should().BeFalse();
            child.Disposed.Should().BeTrue();
            _control.View.Should().Be(new ServerView(ServerState.Stopped));
        }

        [Fact]
        public async Task Stop_EndsAServerThatDoesNotStop()
        {
            await _control.StartAsync(Ct);
            Announce(_processes.Children[0].Id);
            await _control.RefreshAsync(Ct);
            _api.StopAccepted = false;

            await _control.StopAsync(Ct);

            _processes.Children[0].Killed.Should().BeTrue();
            _control.View.State.Should().Be(ServerState.Stopped);
        }

        [Fact]
        public async Task Restart_StopsAndStartsAgain()
        {
            await _control.StartAsync(Ct);
            var first = _processes.Children[0];
            Announce(first.Id);
            await _control.RefreshAsync(Ct);
            _api.OnStop = () =>
            {
                first.HasExited = true;
                _processes.Alive.Remove(first.Id);
            };

            await _control.RestartAsync(Ct);

            _processes.Started.Should().HaveCount(2);
            _control.View.Should().Be(new ServerView(ServerState.Starting, Ours: true));
        }

        [Fact]
        public async Task AServerWhosePortIsTaken_SaysSo_AndWhereToChooseAnother()
        {
            await _control.StartAsync(Ct);
            var child = _processes.Children[0];

            child.HasExited = true;
            child.ExitCode = ServerExitCodes.PortUnavailable;
            await _control.RefreshAsync(Ct);

            _control.View.State.Should().Be(ServerState.Stopped);
            _control.View.Problem.Should().Contain("ports are used by another program")
                .And.Contain(Path.Combine(_folder.Path, "settings.json"));
        }

        [Fact]
        public async Task AServerThatExits_IsStopped_WithTheReason_UntilStartedAgain()
        {
            await _control.StartAsync(Ct);
            var child = _processes.Children[0];
            Announce(child.Id);
            await _control.RefreshAsync(Ct);

            child.HasExited = true;
            child.ExitCode = 1;
            _processes.Alive.Remove(child.Id);
            await _control.RefreshAsync(Ct);

            _control.View.State.Should().Be(ServerState.Stopped);
            _control.View.Problem.Should().Contain("exit code 1").And.Contain("log");
            await _control.RefreshAsync(Ct);
            _control.View.Problem.Should().NotBeNull("it stays until the next start");

            await _control.StartAsync(Ct);
            _control.View.Problem.Should().BeNull();
        }

        [Fact]
        public async Task AServerThatNeverAnnouncesItself_IsEnded_AfterTheTimeout()
        {
            await _control.StartAsync(Ct);

            _clock.Now += ServerControl.StartTimeout - TimeSpan.FromSeconds(1);
            await _control.RefreshAsync(Ct);
            _control.View.State.Should().Be(ServerState.Starting);

            _clock.Now += TimeSpan.FromSeconds(2);
            await _control.RefreshAsync(Ct);

            _processes.Children[0].Killed.Should().BeTrue();
            _control.View.State.Should().Be(ServerState.Stopped);
            _control.View.Problem.Should().Contain("did not start within 60 s");
        }

        [Fact]
        public async Task ARunningServerThatDoesNotAnswer_SaysSo()
        {
            _processes.Alive.Add(42);
            Announce(42);
            _api.Status = null;

            await _control.RefreshAsync(Ct);

            _control.View.State.Should().Be(ServerState.Running);
            _control.View.Devices.Should().BeNull();
            _control.View.Problem.Should().Be("Not answering at http://localhost:5267.");
        }

        [Fact]
        public async Task NoServerProgram_SaysWhereToPutIt()
        {
            using var control = new ServerControl(new TrayOptions(_folder.Path, false, null), _processes, _api, _clock);

            await control.StartAsync(Ct);

            _processes.Started.Should().BeEmpty();
            control.View.State.Should().Be(ServerState.Stopped);
            control.View.Problem.Should().Contain("not found").And.Contain("--server");
        }

        [Fact]
        public async Task AFailedStart_SaysWhy()
        {
            _processes.StartFails = new System.ComponentModel.Win32Exception("Access is denied");

            await _control.StartAsync(Ct);

            _control.View.Should().Be(new ServerView(ServerState.Stopped, Problem: "Can't start the server: Access is denied"));
        }
    }
}
