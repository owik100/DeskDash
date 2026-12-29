using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>What Claude Code says of its sessions and when it is asked. Claude Code itself is never started here.</summary>
    public sealed class ClaudeCodeSessionsTests : IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("deskdash-sessions-").FullName;
        private readonly Clock _time = new();
        private readonly ClaudeCodeSessions _source;
        private Func<(string, string)?> _answer = () => ("[]", "");
        private int _asked;

        public ClaudeCodeSessionsTests() => _source = new ClaudeCodeSessions(_time, _folder, () =>
        {
            _asked++;
            return _answer();
        });

        public void Dispose() => Directory.Delete(_folder, recursive: true);

        private static string Entry(string more, int pid = 7, string id = "11111111-2222") =>
            $$"""{"pid":{{pid}},"cwd":"C:\\Projects\\Secret client\\web-shop\\","kind":"interactive","startedAt":1800000000000,"sessionId":"{{id}}","name":"Add a login page"{{more}}}""";

        private AgentSession Only(string entry)
        {
            _answer = () => ($"[{entry}]", "");
            _time.Now += ClaudeCodeSessions.RetryAfter;
            return _source.Read().Sessions.Should().ContainSingle().Subject;
        }

        /// <summary>As Claude Code writes the file of a session.</summary>
        private void Write(string status, long at, int pid = 7) =>
            File.WriteAllText(Path.Combine(_folder, $"{pid}.json"), $$"""{"pid":{{pid}},"status":"{{status}}","statusUpdatedAt":{{at}}}""");

        [Fact]
        public void ASession_HasItsNameAndFolder_ButNeitherItsPathNorItsOwnId()
        {
            var session = Only(Entry(""","status":"busy" """));

            session.Should().BeEquivalentTo(new { Name = "Add a login page", Folder = "web-shop", State = AgentState.Working, Need = (AgentNeed?)null });
            session.Id.Should().HaveLength(12).And.NotContain("1111");
            Only(Entry(""","status":"idle" """)).Id.Should().Be(session.Id, "it is the same session");
            Only(Entry(""","status":"idle" """, id: "other")).Id.Should().NotBe(session.Id);
        }

        [Theory]
        [InlineData(""","status":"busy" """, AgentState.Working, null)]
        [InlineData(""","status":"idle" """, AgentState.Idle, null)]
        [InlineData("", AgentState.Idle, null)]
        [InlineData(""","status":"something new" """, AgentState.Idle, null)]
        [InlineData(""","status":"waiting","waitingFor":"permission prompt" """, AgentState.Waiting, AgentNeed.Permission)]
        [InlineData(""","status":"waiting","waitingFor":"sandbox request" """, AgentState.Waiting, AgentNeed.Permission)]
        [InlineData(""","status":"waiting","waitingFor":"input needed" """, AgentState.Waiting, AgentNeed.Answer)]
        [InlineData(""","status":"waiting","waitingFor":"dialog open" """, AgentState.Waiting, null)]
        [InlineData(""","status":"waiting" """, AgentState.Waiting, null)]
        [InlineData(""","state":"working" """, AgentState.Working, null)]
        [InlineData(""","state":"blocked" """, AgentState.Waiting, null)]
        [InlineData(""","status":"idle","state":"done" """, AgentState.Idle, null)]
        public void TheState_IsWhatClaudeCodeSays(string more, AgentState state, AgentNeed? need)
        {
            var session = Only(Entry(more));
            (session.State, session.Need).Should().Be((state, need));
        }

        [Fact]
        public void TheTimeOfTheState_IsFromTheFile_OrFromTheChangeSeenHere()
        {
            Only(Entry(""","status":"busy" """)).Since.Should().BeNull("it may work for long already");
            Only(Entry(""","status":"idle" """)).Since.Should().Be(_time.Now);
            var changed = _time.Now;
            Only(Entry(""","status":"idle" """)).Since.Should().Be(changed);

            Write("idle", 1_800_000_123_000);
            Only(Entry(""","status":"idle" """)).Since.Should().Be(DateTimeOffset.FromUnixTimeSeconds(1_800_000_123));
            Only(Entry(""","status":"busy" """)).Since.Should().Be(_time.Now, "the file still tells of the state before");
        }

        [Fact]
        public void ClaudeCode_IsAskedOnlyAfterAFileChanged_OrOnceInAWhile()
        {
            Write("busy", 1);
            _source.Read();
            for (var second = 0; second < 20; second++)
            {
                _time.Now += TimeSpan.FromSeconds(1);
                _source.Read();
            }

            _asked.Should().Be(1);

            Write("idle", 2, pid: 8);
            _source.Read();
            _source.Read();
            _asked.Should().Be(2);

            File.Delete(Path.Combine(_folder, "8.json"));
            _source.Read();
            _asked.Should().Be(3);

            _time.Now += ClaudeCodeSessions.AskEvery;
            _source.Read();
            _asked.Should().Be(4);
        }

        [Fact]
        public void WithoutClaudeCode_OrWithAnOldOne_ItSaysSo_AndLooksAgainLater()
        {
            _answer = () => null;
            _source.Read().Problem.Should().Be(AgentProblem.NotInstalled);
            _time.Now += ClaudeCodeSessions.AskEvery;
            _source.Read().Problem.Should().Be(AgentProblem.NotInstalled);
            _asked.Should().Be(1);

            _answer = () => ("", "error: unknown option '--json'");
            _time.Now += ClaudeCodeSessions.RetryAfter;
            _source.Read().Problem.Should().Be(AgentProblem.Outdated);

            _answer = () => ("A notice\n[]", "");
            _time.Now += ClaudeCodeSessions.RetryAfter;
            _source.Read().Should().BeEquivalentTo(new AgentSessions([]));
        }

        [Fact]
        public void AFailure_LastsUntilTheNextTry()
        {
            _answer = () => throw new TimeoutException();
            FluentActions.Invoking(_source.Read).Should().Throw<AgentSessionsException>();
            _answer = () => ("nothing of use", "");
            FluentActions.Invoking(_source.Read).Should().Throw<AgentSessionsException>();
            _asked.Should().Be(1);

            _time.Now += ClaudeCodeSessions.RetryAfter;
            FluentActions.Invoking(_source.Read).Should().Throw<AgentSessionsException>().WithMessage("*did not list*");
            _answer = () => ("[]", "");
            _time.Now += ClaudeCodeSessions.RetryAfter;
            _source.Read().Problem.Should().BeNull();
        }

        [Fact]
        public void AFolderThatIsNotThere_IsNoTrouble()
        {
            var source = new ClaudeCodeSessions(_time, Path.Combine(_folder, "none"), () => ($"[{Entry(""","status":"busy" """)}, 3, {{}}]", ""));
            source.Read().Sessions.Should().ContainSingle();
        }

        private sealed class Clock : TimeProvider
        {
            public DateTimeOffset Now { get; set; } = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);

            public override DateTimeOffset GetUtcNow() => Now;
        }
    }
}
