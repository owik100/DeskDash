using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DeskDash.Server.Tests.Platform;

public class CodexSessionsTests
{
    private readonly Clock _time = new();
    private string[]? _threads = [];
    private bool _installed = true;
    private int _asked;
    private bool _fails;
    private bool _hasWindow = true;
    private bool _asks;
    private readonly List<string> _said = [];
    private volatile bool _holds;

    private CodexSessions Codex() => new(_time, () => _installed, () =>
    {
        _asked++;
        return _fails ? throw new AgentSessionsException("No answer") : _threads?.Select(t => new CodexThread(JsonDocument.Parse(t).RootElement, _asks ? [new("m", null, [new(0, "Tea?", ["Yes"])])] : [])).ToList();
    }, () => _hasWindow);

    private static string Thread(string id, string status, string more = "") =>
        $$"""{"id":"{{id}}","name":"Login page","preview":"the first words","cwd":"C:\\Projects\\webshop","updatedAt":1799999000,"parentThreadId":null,"ephemeral":false,"status":{{status}}{{more}}}""";

    private static string Active(params string[] flags) => $$"""{"type":"active","activeFlags":{{JsonSerializer.Serialize(flags)}}}""";

    [Theory]
    [InlineData("""{"type":"idle"}""", AgentState.Idle, null)]
    [InlineData("""{"type":"systemError"}""", AgentState.Idle, null)]
    [InlineData("""{"type":"active","activeFlags":[]}""", AgentState.Working, null)]
    [InlineData("""{"type":"active"}""", AgentState.Working, null)]
    [InlineData("""{"type":"active","activeFlags":["waitingOnApproval"]}""", AgentState.Waiting, AgentNeed.Permission)]
    [InlineData("""{"type":"active","activeFlags":["waitingOnUserInput"]}""", AgentState.Waiting, AgentNeed.Answer)]
    [InlineData("""{"type":"active","activeFlags":["somethingNew"]}""", AgentState.Working, null)]
    public void ASession_HasTheStateCodexSays(string status, AgentState state, AgentNeed? need)
    {
        _threads = [Thread("a", status)];

        Codex().Read().Sessions.Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { Id = AgentSession.IdOf("codex", "a"), Name = "Login page", Folder = "webshop", State = state, Need = need });
    }

    [Fact]
    public void HelpersAndPassingThreads_AreNoSessions_AndTheFirstWordsAreNoName()
    {
        _threads =
        [
            """{"id":"helper","parentThreadId":"a","status":{"type":"idle"}}""",
            """{"id":"passing","ephemeral":true,"status":{"type":"idle"}}""",
            """{"id":"closed","status":{"type":"notLoaded"}}""",
            """{"id":"odd"}""",
            """{"id":"new","name":null,"preview":"the first words","cwd":"C:\\Projects\\api\\","status":{"type":"idle"}}""",
        ];

        var session = Codex().Read().Sessions.Should().ContainSingle().Subject;
        session.Name.Should().BeNull();
        session.Folder.Should().Be("api");
        session.Since.Should().BeNull();
    }

    [Fact]
    public void AQuestionLeftAtTheEndOfItsTurn_IsWaitedWith()
    {
        _threads = [Thread("a", """{"type":"idle"}""")];
        _asks = true;

        var session = Codex().Read().Sessions.Should().ContainSingle().Subject;
        (session.State, session.Need, session.Since?.ToUnixTimeSeconds()).Should().Be((AgentState.Waiting, AgentNeed.Answer, 1_799_999_000));
    }

    [Fact]
    public void WithNoTerminalLeft_OnlyWhatStillWorks_AndTheOnesOfOtherWindowsStay()
    {
        const string Terminal = ""","originator":"codex-tui" """;
        _threads = [Thread("rests", """{"type":"idle"}""", Terminal), Thread("works", Active(), Terminal), Thread("editor", """{"type":"idle"}""", ""","originator":"codex_vscode" """)];
        var codex = Codex();
        codex.Read().Sessions.Should().HaveCount(3);

        _hasWindow = false;
        codex.Read().Sessions.Select(s => s.Id).Should().Equal(AgentSession.IdOf("codex", "works"), AgentSession.IdOf("codex", "editor"));
    }

    [Fact]
    public void ItsTime_IsThatOfTheChangeSeen()
    {
        var codex = Codex();
        _threads = [Thread("a", """{"type":"idle"}"""), Thread("b", Active())];
        codex.Read().Sessions.Select(s => s.Since?.ToUnixTimeSeconds()).Should().Equal(1_799_999_000, null);

        _time.Advance(TimeSpan.FromSeconds(5));
        _threads = [Thread("a", Active()), Thread("b", Active())];
        codex.Read().Sessions.Select(s => s.Since?.ToUnixTimeSeconds()).Should().Equal(1_800_000_005, null);

        _time.Advance(TimeSpan.FromSeconds(5));
        codex.Read().Sessions[0].Since!.Value.ToUnixTimeSeconds().Should().Be(1_800_000_005);
        _threads = [Thread("a", Active("waitingOnApproval"))];
        codex.Read().Sessions[0].Since!.Value.ToUnixTimeSeconds().Should().Be(1_800_000_010);
    }

    [Fact]
    public void WhenItsServerDoesNotRun_NoSessionIsOpen_OrCodexIsNotHere()
    {
        _threads = null;
        Codex().Read().Should().BeEquivalentTo(new AgentSessions([]));

        _installed = false;
        Codex().Read().Problem.Should().Be(AgentProblem.NotInstalled);
    }

    [Fact]
    public void AfterAFailure_ItIsAskedAgainOnlyLater()
    {
        var codex = Codex();
        _fails = true;
        codex.Invoking(c => c.Read()).Should().Throw<AgentSessionsException>();
        codex.Invoking(c => c.Read()).Should().Throw<AgentSessionsException>();
        _asked.Should().Be(1);

        _fails = false;
        _time.Advance(CodexSessions.RetryAfter);
        codex.Read().Problem.Should().BeNull();
        codex.Read();
        _asked.Should().Be(3);
    }

    [Fact]
    public async Task ItJoinsTheServerOfCodex_AndAgainAfterThatEnded()
    {
        var folder = Directory.CreateTempSubdirectory("dd-codex-").FullName;
        try
        {
            using var joined = new CodexServer(folder, TimeSpan.FromSeconds(30));
            var codex = new CodexSessions(_time, joined);
            codex.Read().Should().BeEquivalentTo(new AgentSessions([]), "nobody listens yet");
            for (var round = 0; round < 2; round++)
            {
                await using (var server = await CodexListens(folder))
                {
                    AgentState?[] states = [AgentState.Working, AgentState.Waiting, AgentState.Idle];
                    codex.Read().Sessions.Select(s => (AgentState?)s.State).Should().Equal(states);
                    codex.Read().Sessions.Select(s => (AgentState?)s.State).Should().Equal(states, "the same connection answers again");
                    _holds = true;
                    var asks = new CodexAsks(_time, joined);
                    asks.Look().Select(a => a.Questions[0].Question).Should().Equal("Which?", "Change this file?", "Tea?");
                    asks.Look()[1].Permission!.What.Should().Be("add C:\\a.txt\nhello");
                    asks.Answer(asks.Look()[1], [["Allow"]]).Should().Be(AgentAnswerResult.Taken);
                    var held = asks.Look().Single(a => a.Questions[0].Question == "Which?");
                    asks.Answer(held, [["B"]]).Should().Be(AgentAnswerResult.Taken);
                    asks.Answer(held, [["B"]]).Should().Be(AgentAnswerResult.Gone);
                    asks.Answer(asks.Look().Single(), [["Yes"]]).Should().Be(AgentAnswerResult.Taken);
                    asks.Look().Should().BeEmpty();
                    _said.Should().Equal("""held {"decision":"accept"}""", """held {"answers":{"q":{"answers":["B"]}}}""", "turn/start asks");
                    _said.Clear();
                }

                _holds = false;
                codex.Read().Sessions.Should().BeEmpty("Codex was closed");
            }
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    /// <summary>Speaks as much of Codex's protocol as is asked, with a notice before each answer; one thread is gone meanwhile.</summary>
    private async Task<WebApplication> CodexListens(string folder)
    {
        var path = Path.Combine(Directory.CreateDirectory(Path.Combine(folder, "app-server-control")).FullName, "app-server-control.sock");
        File.Delete(path);
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.ListenUnixSocket(path));
        var app = builder.Build();
        app.UseWebSockets();
        app.Run(async context =>
        {
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            var buffer = new byte[4096];
            try
            {
                while (await socket.ReceiveAsync(buffer, app.Lifetime.ApplicationStopping) is { MessageType: WebSocketMessageType.Text } got)
                {
                    var message = JsonDocument.Parse(buffer.AsMemory(0, got.Count)).RootElement;
                    if (!message.TryGetProperty("id", out var id))
                    {
                        continue;
                    }

                    if (message.TryGetProperty("result", out var result))
                    {
                        _said.Add($"held {result}");
                        continue;
                    }

                    if (message.GetProperty("method").GetString() == "turn/start")
                    {
                        _said.Add($"turn/start {Of(message)}");
                    }

                    var answer = message.GetProperty("method").GetString() switch
                    {
                        "initialize" => "\"result\":{}",
                        "thread/loaded/list" => "\"result\":{\"data\":[\"a\",\"asks\",\"answered\",\"gone\"],\"nextCursor\":null}",
                        "thread/read" when Of(message) == "a" => $"\"result\":{{\"thread\":{Thread("a", Active(_holds ? ["waitingOnUserInput"] : []))}}}",
                        "thread/read" when Of(message) is "asks" or "answered" => $"\"result\":{{\"thread\":{Thread(Of(message), "{\"type\":\"idle\"}")}}}",
                        "thread/items/list" => $"\"result\":{{\"data\":[{(Of(message) == "asks" ? "" : User + ",")}{Said},{Asked},{User}]}}",
                        "thread/resume" when !message.GetProperty("params").TryGetProperty("initialTurnsPage", out _) => "\"result\":{}",
                        "thread/resume" => $"\"result\":{{\"initialTurnsPage\":{{\"data\":[{{\"items\":[{Files}]}}]}}}}",
                        "turn/start" => "\"result\":{}",
                        _ => "\"error\":{\"code\":-32600,\"message\":\"no such thread\"}",
                    };
                    string[] notices = message.GetProperty("method").GetString() == "thread/resume" ? [Holds, Wants] : ["{\"method\":\"account/updated\",\"params\":{}}"];
                    foreach (var line in notices.Append($"{{\"id\":{id},{answer}}}"))
                    {
                        await socket.SendAsync(Encoding.UTF8.GetBytes(line), WebSocketMessageType.Text, true, CancellationToken.None);
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
            {
                // The test is done with it.
            }
        });
        await app.StartAsync();
        return app;
    }

    private const string Holds = """{"method":"item/tool/requestUserInput","id":7,"params":{"threadId":"a","itemId":"i","questions":[{"id":"q","header":"","question":"Which?","options":[{"label":"A","description":""},{"label":"B","description":"Better"}]}]}}""";
    private const string Wants = """{"method":"item/fileChange/requestApproval","id":8,"params":{"threadId":"a","itemId":"f","startedAtMs":1700000000000,"reason":null}}""";
    private const string Files = """{"type":"fileChange","id":"f","changes":[{"path":"C:\\a.txt","kind":{"type":"add"},"diff":"hello"}]}""";
    private const string User = """{"turnId":"t","item":{"type":"userMessage","id":"1"}}""";
    private const string Said = """{"turnId":"t","item":{"type":"agentMessage","id":"3","text":"Waiting","questions":null}}""";
    private const string Asked = """{"turnId":"t","item":{"type":"agentMessage","id":"2","text":"","questions":[{"title":"Tea?","options":["Yes","No"]}]}}""";

    private static string Of(JsonElement message) => message.GetProperty("params").GetProperty("threadId").GetString()!;

    private sealed class Clock : TimeProvider
    {
        private DateTimeOffset _now = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(TimeSpan by) => _now += by;
    }
}
