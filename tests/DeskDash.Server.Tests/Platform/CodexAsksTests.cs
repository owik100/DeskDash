using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform;

public class CodexAsksTests
{
    private readonly Clock _time = new();
    private readonly List<string> _said = [];
    private List<CodexThread>? _threads = [];
    private bool _taken = true;
    private bool _hasWindow = true;
    private Exception? _fails;
    private int _looked;

    private CodexAsks Codex() => new(
        _time,
        () =>
        {
            _looked++;
            return _fails is null ? _threads : throw _fails;
        },
        (thread, text) =>
        {
            _said.Add($"{thread}: {text}");
            return _taken;
        },
        (thread, request, result) =>
        {
            _said.Add($"{thread} {request.GetProperty("id")}: {JsonSerializer.Serialize(result)}");
            return _taken;
        },
        () => _hasWindow);

    private static JsonElement Json(string json) => JsonDocument.Parse(json).RootElement;

    private static JsonElement Thread(string id, string state = "idle") =>
        Json($$"""{"id":"{{id}}","cwd":"C:\\Projects\\webshop","originator":"codex-tui","status":{"type":"{{state}}","activeFlags":[]} }""");

    private static CodexThread Asking(string id, params CodexQuestion[] questions) => new(Thread(id), [new("m1", 1_800_000_000_500, questions)]);

    private static CodexThread Holding(string questions) =>
        new(Thread("a", "active"), [], [new(Json($$"""{"id":7,"method":"item/tool/requestUserInput","params":{"threadId":"a","itemId":"i","questions":{{questions}} } }"""))]);

    private static CodexThread Wanting(params (string Method, string Fields, string? Item)[] requests) => new(Thread("a", "active"), [], [.. requests.Select((r, i) => new CodexRequest(
        Json($$"""{"id":{{i}},"method":"item/{{r.Method}}/requestApproval","params":{"threadId":"a","itemId":"i{{i}}","startedAtMs":180000000{{i}}000,{{r.Fields}} } }"""), r.Item is null ? null : Json(r.Item)))]);

    [Fact]
    public void AQuestionItGoesOnWithout_IsAnsweredWithAMessage()
    {
        _threads = [Asking("a", new(0, "Tea or $coffee?", ["Tea", "Coffee"]), new(1, "Mleko @home?", ["Tak, proszę", "Nie"]))];
        var codex = Codex();

        var ask = codex.Look().Should().ContainSingle().Subject;
        ask.Session.Should().Be(AgentSession.IdOf("codex", "a"));
        (ask.App, ask.Folder, ask.At.ToUnixTimeSeconds()).Should().Be(("codex", "webshop", 1_800_000_000));
        ask.Questions.Select(q => (q.Question, q.Multiple, q.Options.Count)).Should().Equal(("Tea or $coffee?", false, 2), ("Mleko @home?", false, 2));

        codex.Answer(ask, [["Coffee"], ["Tak, proszę"]]).Should().Be(AgentAnswerResult.Taken);
        _said.Should().Equal(
            "a: <send_user_message_question_reply>\n"
            + """[{"answer":"Coffee","question":"Tea or \u0024coffee?","questionItemId":"[\"request_user_input_async\",\"m1\",0]"},{"answer":"Tak, proszę","question":"Mleko \u0040home?","questionItemId":"[\"request_user_input_async\",\"m1\",1]"}]"""
            + "\n</send_user_message_question_reply>");
        codex.Look().Should().BeEmpty("Codex may say a little later that it has the answer");
        codex.Answer(ask, [["Tea"], ["Nie"]]).Should().Be(AgentAnswerResult.Gone);
        _said.Should().HaveCount(1);
    }

    [Fact]
    public void AQuestionItStandsStillFor_IsAnsweredByItsIds()
    {
        _threads = [Holding("""[{"id":"drink","header":"Drink","question":"Which?","options":[{"label":"Tea","description":"Green"},{"label":"Coffee","description":""}]}]""")];
        var codex = Codex();

        var ask = codex.Look().Should().ContainSingle().Subject;
        ask.Questions.Should().BeEquivalentTo([new AgentAskQuestion("Which?", "Drink", false, [new("Tea", "Green"), new("Coffee", null)])]);
        codex.Answer(ask, [["Tea"]]).Should().Be(AgentAnswerResult.Taken);
        _said.Should().Equal("""a 7: {"answers":{"drink":{"answers":["Tea"]}}}""");
    }

    [Fact]
    public void WhatItWantsToDo_IsShownWhole_AndTakesAYesOrANo()
    {
        const string shell = """\"C:\\WINDOWS\\powershell.exe\" -Command 'echo hi > a.txt'""";
        const string decisions = """ "availableDecisions":["accept",{"acceptWithExecpolicyAmendment":{}},"cancel"] """;
        _threads =
        [
            Wanting(
                ("commandExecution", $$"""{{decisions}},"reason":"To make a file","command":"{{shell}}","cwd":"C:\\Projects\\webshop","commandActions":[{"type":"unknown","command":"echo hi > a.txt"}]""", null),
                ("commandExecution", """ "command":"bash -c ls","cwd":"D:\\other","commandActions":[{"type":"unknown","command":"ls"}],"additionalPermissions":{"network":{"enabled":true}} """, null),
                ("commandExecution", """ "networkApprovalContext":{"host":"example.com","protocol":"https"} """, null),
                ("fileChange", """ "reason":null,"grantRoot":"C:\\x" """, """{"changes":[{"path":"C:\\a.txt","kind":{"type":"add"},"diff":"hello\n"},{"path":"C:\\b.txt","kind":{"type":"update","move_path":"C:\\c.txt"},"diff":"@@\n-a\n+b"}]}""")),
        ];
        var codex = Codex();

        var asks = codex.Look();
        asks.Select(a => (a.Questions.Single().Question, a.Permission!.What, a.Permission.Why)).Should().Equal(
            ("Run this command?", "echo hi > a.txt", "To make a file"),
            ("Run this command?", "bash -c ls\nin D:\\other\nwith {\"network\":{\"enabled\":true}}", null),
            ("Let it connect?", "https example.com", null),
            ("Change these files?", "add C:\\a.txt\nhello\n\nupdate C:\\b.txt → C:\\c.txt\n@@\n-a\n+b\nAnd whatever else it writes in C:\\x", null));
        asks.Select(a => a.At.ToUnixTimeSeconds()).Should().Equal(1_800_000_000, 1_800_000_001, 1_800_000_002, 1_800_000_003);

        codex.Answer(asks[0], [["Allow"]]).Should().Be(AgentAnswerResult.Taken);
        codex.Answer(asks[3], [["Deny"]]).Should().Be(AgentAnswerResult.Taken);
        _said.Should().Equal("""a 0: {"decision":"accept"}""", """a 3: {"decision":"cancel"}""");
        codex.Look().Should().HaveCount(2);
    }

    [Theory]
    [InlineData("commandExecution", """ "command":"ls","kind":"writeStdin" """, null)]
    [InlineData("commandExecution", """ "command":"ls","availableDecisions":["cancel"] """, null)]
    [InlineData("commandExecution", """ "command":null """, null)]
    [InlineData("fileChange", """ "reason":"Why" """, null)]
    [InlineData("fileChange", """ "reason":"Why" """, """{"changes":[{"path":"a.txt","kind":{"type":"add"}}]}""")]
    [InlineData("fileChange", """ "reason":"Why" """, """{"changes":[]}""")]
    public void WhatDoesNotSayAllItIsFor_IsLeftToThePc(string method, string fields, string? item)
    {
        _threads = [Wanting((method, fields, item))];

        Codex().Look().Should().BeEmpty();
    }

    [Theory]
    [InlineData("""[{"id":"a","question":"Name?","options":null}]""")]
    [InlineData("""[{"id":"a","question":"Name?","options":[]}]""")]
    [InlineData("""[{"id":"a","question":"Password?","isSecret":true,"options":[{"label":"One","description":""}]}]""")]
    [InlineData("[]")]
    public void WhatTakesWordsOrASecret_IsLeftToThePc(string questions)
    {
        _threads = [Holding(questions), Asking("b", new CodexQuestion(0, "Tea?", ["Yes"]), new CodexQuestion(1, "Name?", null))];

        Codex().Look().Should().BeEmpty();
    }

    [Fact]
    public void AnsweredOnThePc_OrItsTerminalClosed_ItIsGone()
    {
        _threads = [Asking("a", new CodexQuestion(0, "Tea?", ["Yes"]))];
        var codex = Codex();
        var ask = codex.Look().Single();
        _hasWindow = false;
        _time.Advance(TimeSpan.FromSeconds(1));
        codex.Look().Should().BeEmpty();

        _hasWindow = true;
        _threads = [new CodexThread(Thread("a"), [])];
        codex.Answer(ask, [["Yes"]]).Should().Be(AgentAnswerResult.Gone);

        _threads = [Asking("a", new CodexQuestion(0, "Tea?", ["Yes"]))];
        _taken = false;
        codex.Answer(ask, [["Yes"]]).Should().Be(AgentAnswerResult.Gone);
        _threads = null;
        codex.Answer(ask, [["Yes"]]).Should().Be(AgentAnswerResult.Gone, "Codex was closed");
    }

    [Fact]
    public void WithoutAnAnswerOfCodex_NothingIsAsked_AndItIsLeftAloneForAWhile()
    {
        _threads = [Asking("a", new CodexQuestion(0, "Tea?", ["Yes"]))];
        var codex = Codex();
        var ask = codex.Look().Single();
        codex.Look();
        _looked.Should().Be(1, "once a second is enough");

        _fails = new AgentSessionsException("No answer");
        codex.Invoking(c => c.Answer(ask, [["Yes"]])).Should().Throw<AgentSessionsException>("the user is told, not that it was answered");
        _time.Advance(TimeSpan.FromSeconds(1));
        codex.Look().Should().BeEmpty();
        _time.Advance(TimeSpan.FromSeconds(30));
        codex.Look();
        _looked.Should().Be(3);
        _fails = null;
        _time.Advance(TimeSpan.FromSeconds(30));
        codex.Look().Should().ContainSingle();
    }

    [Fact]
    public void TheLastMessages_TellWhatIsStillAsked()
    {
        static string User(string text) => $$"""{"item":{"type":"userMessage","content":[{"type":"text","text":{{JsonSerializer.Serialize(text)}} }]} }""";
        static string Asks(string id, params string[] titles) =>
            $$"""{"item":{"type":"agentMessage","id":"{{id}}","questions":[{{string.Join(',', titles.Select(t => $$"""{"title":"{{t}}","options":["Yes"]}"""))}}]} }""";
        static string Left(params string[] items) => string.Join(' ', CodexQuestions.Unanswered(items.Select(Json)).Select(m => $"{m.ItemId}:{string.Join('+', m.Questions.Select(q => q.Title))}"));
        const string Said = """{"item":{"type":"agentMessage","id":"x","questions":null}}""";
        var reply = CodexQuestions.Reply("m1", [(new CodexQuestion(0, "A", ["Yes"]), "Yes")]);

        // The newest first, as Codex gives them.
        Left(Said, Asks("m1", "A", "B"), User("Go")).Should().Be("m1:A+B");
        Left(Said, User(reply), Asks("m1", "A", "B"), User("Go")).Should().Be("m1:B");
        Left(Asks("m2", "C"), User(reply), Asks("m1", "A", "B"), User("Go")).Should().Be("m1:B m2:C");
        Left(Said, User("Neither"), Asks("m1", "A", "B")).Should().BeEmpty("the user said something else");
        Left(User("<send_user_message_question_reply>\nnot json\n</send_user_message_question_reply>"), Asks("m1", "A")).Should().BeEmpty();
        Left(Said, """{"item":{"type":"reasoning"}}""", "{}").Should().BeEmpty();
    }

    private sealed class Clock : TimeProvider
    {
        private DateTimeOffset _now = DateTimeOffset.FromUnixTimeSeconds(1_800_000_000);

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(TimeSpan by) => _now += by;
    }
}
