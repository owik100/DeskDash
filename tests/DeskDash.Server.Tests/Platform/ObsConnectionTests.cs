using System.Net;
using System.Net.Sockets;
using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using DeskDash.Modules.Obs;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>The connection to OBS against a server that speaks its protocol; never the real OBS.</summary>
    public sealed class ObsConnectionTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ObsAccessStore _store;
        private readonly SteppedTime _time = new();
        private bool _running = true;

        public ObsConnectionTests()
        {
            _store = new ObsAccessStore(Path.Combine(_folder, "obs.json"), new Plain(), NullLogger<ObsAccessStore>.Instance);
        }

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private ObsConnection Connection(TimeSpan? idle = null) =>
            new(_store, () => _running, _time, NullLogger<ObsConnection>.Instance) { Idle = idle ?? TimeSpan.FromSeconds(60) };

        private static async Task<ObsProblem> ProblemOf(IObsController obs) =>
            (await FluentActions.Awaiting(() => obs.GetStatusAsync(Ct)).Should().ThrowAsync<ObsException>()).Which.Problem;

        [Theory]
        [InlineData(null)]
        [InlineData("supersecretpassword")]
        public async Task Connected_ItReadsTheStreamTheRecordingAndTheScenes(string? password)
        {
            await using var server = await FakeObsServer.StartAsync(password);
            _store.Save(server.Port, password);
            using var obs = Connection();

            var status = await obs.GetStatusAsync(Ct);

            status.Stream.Should().Be(new ObsOutput(false, 0, false));
            status.Record.Should().Be(new ObsOutput(true, 65, true));
            status.Scene.Should().Be("Game");
            status.Scenes.Should().Equal("Start", "Game", "Break");

            await obs.GetStatusAsync(Ct);
            server.Connections.Should().Be(1, "it stays connected");
        }

        [Fact]
        public async Task AWrongPassword_IsNotTriedAgainAndAgain_OnlyLater_OrOnceItIsSavedAnew()
        {
            await using var server = await FakeObsServer.StartAsync("right");
            _store.Save(server.Port, "wrong");
            using var obs = Connection();

            (await ProblemOf(obs)).Should().Be(ObsProblem.WrongPassword);
            _time.Step(ObsConnection.Retry);
            (await ProblemOf(obs)).Should().Be(ObsProblem.WrongPassword);
            server.Connections.Should().Be(1);

            _time.Step(ObsConnection.PasswordRetry);
            (await ProblemOf(obs)).Should().Be(ObsProblem.WrongPassword);
            server.Connections.Should().Be(2);

            _store.Save(server.Port, "right");
            (await obs.GetStatusAsync(Ct)).Scene.Should().Be("Game");
        }

        [Fact]
        public async Task WithoutTheNeededPassword_ItSaysSo()
        {
            await using var server = await FakeObsServer.StartAsync("right");
            _store.Save(server.Port, null);
            using var obs = Connection();

            (await ProblemOf(obs)).Should().Be(ObsProblem.NeedsPassword);
        }

        [Fact]
        public async Task WithNobodyAnswering_ItTellsObsBeingOff_FromItsServerBeingOff()
        {
            using var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            var free = ((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            _store.Save(free, null);
            using var obs = Connection();

            (await ProblemOf(obs)).Should().Be(ObsProblem.ServerOff);
            _running = false;
            _time.Step(ObsConnection.Retry);
            (await ProblemOf(obs)).Should().Be(ObsProblem.NotRunning);
        }

        [Fact]
        public async Task AnotherProgramOnThePort_IsNotObs()
        {
            using var other = new TcpListener(IPAddress.Loopback, 0);
            other.Start();
            var answering = Task.Run(async () =>
            {
                using var client = await other.AcceptTcpClientAsync(Ct);
                await client.GetStream().ReadExactlyAsync(new byte[16], Ct);
                await client.GetStream().WriteAsync("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray(), Ct);
            }, Ct);
            _store.Save(((IPEndPoint)other.LocalEndpoint).Port, null);
            using var obs = Connection();

            (await ProblemOf(obs)).Should().Be(ObsProblem.NotObs);
            await answering;
        }

        [Fact]
        public async Task ItStartsAndStops_AndWhatIsSoAlready_IsFine()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection();

            await obs.SetStreamingAsync(true, Ct);
            await obs.SetRecordingAsync(false, Ct);
            await obs.SetSceneAsync("Break", Ct);
            server.Asked.Should().Equal("StartStream", "StopRecord", """SetCurrentProgramScene {"sceneName":"Break"}""");

            server.Answers["StartStream"] = 500;
            server.Answers["StopRecord"] = 501;
            await obs.SetStreamingAsync(true, Ct);
            await obs.SetRecordingAsync(false, Ct);

            server.Answers["StopStream"] = 500;
            await FluentActions.Awaiting(() => obs.SetStreamingAsync(false, Ct)).Should().ThrowAsync<PlatformException>().WithMessage("OBS: No.");
            server.Answers["SetCurrentProgramScene"] = 600;
            await FluentActions.Awaiting(() => obs.SetSceneAsync("Old", Ct)).Should().ThrowAsync<PlatformException>().WithMessage("There is no scene Old in OBS any more");
        }

        [Fact]
        public async Task TheSounds_AreMicrophonesFirst_WithoutPictures_AndReadAgainOnlyWhenTheyChange()
        {
            await using var server = await FakeObsServer.StartAsync();
            server.Answers["GetSpecialInputs"] = """{ "desktop1": "Desktop", "desktop2": null, "mic1": "Mic" }""";
            server.Answers["GetInputList"] = """
                { "inputs": [
                  { "inputName": "Alerts", "inputKind": "browser_source" }, { "inputName": "Logo", "inputKind": "image_source" },
                  { "inputName": "Text", "inputKind": "text", "inputKindCaps": 1 }, { "inputName": "Desktop", "inputKind": "wasapi_output_capture", "inputKindCaps": 2 },
                  { "inputName": "Second mic", "inputKind": "wasapi_input_capture", "inputKindCaps": 2 }, { "inputName": "Mic", "inputKind": "wasapi_input_capture", "inputKindCaps": 2 } ] }
                """;
            server.Answers["GetInputMute"] = """{ "inputMuted": false }""";
            server.Answers["GetInputMute Mic"] = """{ "inputMuted": true }""";
            server.Answers["GetInputMute Logo"] = 604;
            _store.Save(server.Port, null);
            using var obs = Connection();

            (await obs.GetStatusAsync(Ct)).Sounds.Should().Equal(
                new ObsSound("Mic", true, true), new ObsSound("Second mic", false, true), new ObsSound("Desktop", false, false), new ObsSound("Alerts", false, false));
            server.Asked.Should().NotContain(asked => asked.Contains("Text"), "OBS said it has no sound");

            server.Asked.Clear();
            (await obs.GetStatusAsync(Ct)).Sounds.Should().HaveCount(4);
            server.Asked.Should().BeEquivalentTo("GetStreamStatus", "GetRecordStatus", "GetSceneList");

            server.Answers["GetInputMute Mic"] = """{ "inputMuted": false }""";
            await server.SendEventAsync("InputMuteStateChanged");
            await Until(async () => !(await obs.GetStatusAsync(Ct)).Sounds[0].Muted);
        }

        [Fact]
        public async Task ItPausesTheRecording_AndMutesASound()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection();

            await obs.SetRecordingPausedAsync(true, Ct);
            await obs.SetRecordingPausedAsync(false, Ct);
            await obs.SetMutedAsync("Mic", true, Ct);
            server.Asked.Should().Equal("PauseRecord", "ResumeRecord", """SetInputMute {"inputName":"Mic","inputMuted":true}""");

            server.Answers["PauseRecord"] = 502;
            await obs.SetRecordingPausedAsync(true, Ct);
            server.Answers["PauseRecord"] = 501;
            await FluentActions.Awaiting(() => obs.SetRecordingPausedAsync(true, Ct)).Should().ThrowAsync<PlatformException>().WithMessage("OBS isn't recording");
            server.Answers["SetInputMute"] = 600;
            await FluentActions.Awaiting(() => obs.SetMutedAsync("Old", true, Ct)).Should().ThrowAsync<PlatformException>().WithMessage("There is no Old in OBS any more");
        }

        [Fact]
        public async Task WhileObsSwapsItsScenes_ItIsAskedNothing()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection();
            await obs.GetStatusAsync(Ct);

            await server.SendEventAsync("CurrentSceneCollectionChanging");
            await Until(async () =>
            {
                server.Asked.Clear();
                return (await obs.GetStatusAsync(Ct)).Scene == "Game" && server.Asked.IsEmpty;
            });
            await FluentActions.Awaiting(() => obs.SetSceneAsync("Break", Ct)).Should().ThrowAsync<PlatformException>().WithMessage("*try again*");
            server.Asked.Should().BeEmpty();

            await server.SendEventAsync("CurrentSceneCollectionChanged");
            await Until(async () => (await obs.GetStatusAsync(Ct)).Scene == "Game" && !server.Asked.IsEmpty);
        }

        [Fact]
        public async Task WhenObsExits_ItLetsGo_AndComesBackLater()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection();
            await obs.GetStatusAsync(Ct);

            await server.SendEventAsync("ExitStarted");
            await server.Gone.Task.WaitAsync(TimeSpan.FromSeconds(5), Ct);
            (await ProblemOf(obs)).Should().Be(ObsProblem.NotRunning);

            _time.Step(ObsConnection.Retry);
            (await obs.GetStatusAsync(Ct)).Scene.Should().Be("Game");
        }

        [Fact]
        public async Task EndedByTheUserInObs_ItStaysAway_UntilSavedAgain()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection();
            await obs.GetStatusAsync(Ct);

            await server.KickAsync();
            await Until(async () =>
            {
                try
                {
                    await obs.GetStatusAsync(Ct);
                    return false;
                }
                catch (ObsException ex)
                {
                    return ex.Problem == ObsProblem.Ended;
                }
            });
            _time.Step(TimeSpan.FromHours(1));
            (await ProblemOf(obs)).Should().Be(ObsProblem.Ended);
            server.Connections.Should().Be(1);

            _store.Save(server.Port, null);
            (await obs.GetStatusAsync(Ct)).Scene.Should().Be("Game");
        }

        [Fact]
        public async Task AskedNothingForAWhile_ItLetsGo_AndConnectsAgainWhenAsked()
        {
            await using var server = await FakeObsServer.StartAsync();
            _store.Save(server.Port, null);
            using var obs = Connection(idle: TimeSpan.FromMilliseconds(200));
            await obs.GetStatusAsync(Ct);

            await server.Gone.Task.WaitAsync(TimeSpan.FromSeconds(5), Ct);
            (await obs.GetStatusAsync(Ct)).Scene.Should().Be("Game");
            server.Connections.Should().Be(2);
        }

        private static async Task Until(Func<Task<bool>> met)
        {
            for (var i = 0; i < 100; i++)
            {
                if (await met())
                {
                    return;
                }

                await Task.Delay(20, Ct);
            }

            throw new TimeoutException("Not met within 2 s.");
        }

        /// <summary>The real time, moved forward by hand; timers run in real time.</summary>
        private sealed class SteppedTime : TimeProvider
        {
            private TimeSpan _ahead;

            public void Step(TimeSpan by) => _ahead += by;

            public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + _ahead;
        }

        private sealed class Plain : ISecretProtector
        {
            public string Protect(string secret) => secret;

            public string? Unprotect(string encrypted) => encrypted;
        }
    }
}
