using System.Text;
using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DeskDash.Server.Tests.Platform;

public class OpenCodeTests
{
    private const long Now = 1_800_000_000_000;

    private const string Question = """
        {"id":"frm1","sessionID":"helper","title":"Questions","fields":[
          {"key":"q0","title":"Drink","description":"Which?","type":"string","options":[{"value":"tea","label":"Tea","description":"Green"},{"value":"coffee","label":"Coffee","description":""}],"custom":true},
          {"key":"q1","title":"Extras","description":"With what?","type":"multiselect","options":[{"value":"m","label":"Milk"},{"value":"s","label":"Sugar"}]}]}
        """;

    private readonly Clock _time = new();
    private readonly List<string> _said = [];
    private List<OpenCodeSession>? _sessions = [];
    private bool _hasWindow = true;
    private bool _installed = true;

    private OpenCodeSessions Source() => new(_time, () => _installed, () => _sessions, () => _hasWindow);

    private static JsonElement Json(string json) => JsonDocument.Parse(json).RootElement;

    private static OpenCodeSession Session(string id, bool working = false, string? form = null, bool permission = false, long busy = Now - 9000, long? idle = null) => new(
        Json(Info(id, busy, idle)), working, form is null ? [] : [Json(form)], permission);

    private static string Info(string id, long busy = Now - 9000, long? idle = null) => JsonSerializer.Serialize(new
    {
        id,
        title = "Login page",
        location = new { directory = @"C:\Projects\webshop" },
        time = idle is { } at ? new Dictionary<string, long> { ["busy"] = busy, ["idle"] = at } : new Dictionary<string, long> { ["busy"] = busy },
    });

    [Fact]
    public void EachSession_HasItsState_AndSinceWhen()
    {
        _sessions = [Session("works", true), Session("asks", true, Question), Session("needs", true, permission: true), Session("rests", idle: Now - 60_000)];

        Source().Read().Sessions.Select(s => (s.State, s.Need, Since: s.Since?.ToUnixTimeMilliseconds())).Should().Equal(
            (AgentState.Working, null, Now - 9000), (AgentState.Waiting, AgentNeed.Answer, null), (AgentState.Waiting, AgentNeed.Permission, null), (AgentState.Idle, null, Now - 60_000));
        var first = Source().Read().Sessions[0];
        (first.Id, first.Name, first.Folder).Should().Be((AgentSession.IdOf("opencode", "works"), "Login page", "webshop"));
    }

    [Fact]
    public void TheTimeOfAWait_AndOfTheWorkAfterIt_IsThatOfTheChangeSeen()
    {
        var source = Source();
        long? Since() => source.Read().Sessions[0].Since?.ToUnixTimeMilliseconds();
        _sessions = [Session("a", true)];
        Since().Should().Be(Now - 9000);
        _time.Advance(5);
        _sessions = [Session("a", true, Question)];
        Since().Should().Be(Now + 5000);
        _time.Advance(5);
        Since().Should().Be(Now + 5000);
        _sessions = [Session("a", true)];
        Since().Should().Be(Now + 10_000);
        _sessions = [Session("a", idle: Now + 9000)];
        Since().Should().Be(Now + 9000);
        _sessions = [Session("a", true, busy: Now + 9500)];
        Since().Should().Be(Now + 9500);
    }

    [Fact]
    public void OfThoseAtRest_OnlyTheOnesUsedNotLongAgo_AndWhileItIsOpen()
    {
        _sessions = [Session("works", true), Session("recent", idle: Now - 3_500_000), Session("old", idle: Now - 3_700_000), Session("never used")];
        Source().Read().Sessions.Select(s => s.Id).Should().Equal(AgentSession.IdOf("opencode", "works"), AgentSession.IdOf("opencode", "recent"));

        _hasWindow = false;
        Source().Read().Sessions.Should().ContainSingle();

        _sessions = null;
        Source().Read().Should().BeEquivalentTo(new AgentSessions([]));
        _installed = false;
        Source().Read().Problem.Should().Be(AgentProblem.NotInstalled);
    }

    [Theory]
    [InlineData("""{"key":"a","description":"Name?","type":"string"}""")]
    [InlineData("""{"key":"a","description":"How many?","type":"integer"}""")]
    [InlineData("""{"key":"a","description":"Go?","type":"string","options":[]}""")]
    [InlineData("""{"key":"a","description":"Go?","type":"string","options":[{"value":"y","label":"Yes"}],"when":[]}""")]
    public void AFormWithMoreThanAnswersToChoose_IsLeftToThePc(string field)
    {
        _sessions = [Session("a", true, $$"""{"id":"f","sessionID":"a","fields":[{"key":"b","description":"Tea?","type":"string","options":[{"value":"y","label":"Yes"}]},{{field}}]}""")];

        new OpenCodeAsks(_time, () => _sessions, (_, _, _) => AgentAnswerResult.Taken).Look().Should().BeEmpty();
    }

    [Fact]
    public async Task ItAsksTheServerOfOpenCode_AndAnswersThere()
    {
        var folder = Directory.CreateTempSubdirectory("dd-opencode-").FullName;
        try
        {
            await using var app = await OpenCodeListens();
            var known = 7;
            void Registered(string url) => File.WriteAllText(Path.Combine(folder, "service.json"), JsonSerializer.Serialize(new { url, pid = 7, password = "secret" }));
            using var server = new OpenCodeServer(_time, folder, pid => pid == known, TimeSpan.FromSeconds(30));
            server.Sessions().Should().BeNull("there is no file");

            _time.Advance(1);
            Registered(app.Urls.Single());
            var sessions = server.Sessions()!;
            sessions.Select(s => (s.Info.GetProperty("id").GetString(), s.Working, s.Forms.Count, s.NeedsPermission)).Should().Equal(("rests", false, 0, false), ("root", true, 1, true));
            server.Sessions().Should().BeSameAs(sessions, "once a second is enough");

            var asks = new OpenCodeAsks(_time, server);
            var ask = asks.Look().Should().ContainSingle().Subject;
            ask.Session.Should().Be(AgentSession.IdOf("opencode", "root"), "the user knows nothing of its helper");
            ask.Questions.Should().BeEquivalentTo(
            [
                new AgentAskQuestion("Which?", "Drink", false, [new("Tea", "Green"), new("Coffee", null)]),
                new AgentAskQuestion("With what?", "Extras", true, [new("Milk", null), new("Sugar", null)]),
            ]);
            asks.Answer(ask, [["Coffee"], ["Milk", "Sugar"]]).Should().Be(AgentAnswerResult.Taken);
            _said.Should().Equal("""helper frm1 {"answer":{"q0":"coffee","q1":["m","s"]}}""");
            asks.Answer(ask, [["Tea"], ["Milk"]]).Should().Be(AgentAnswerResult.Gone, "it has its answer");
            asks.Look().Should().BeEmpty();

            foreach (var (url, pid) in new[] { ("http://192.0.2.1:80", 7), ("https://127.0.0.1:1", 7), (app.Urls.Single(), 8) })
            {
                _time.Advance(1);
                Registered(url);
                known = pid;
                server.Sessions().Should().BeNull("the password goes only to OpenCode on this computer");
            }

            _time.Advance(1);
            Registered("http://127.0.0.1:1");
            known = 7;
            server.Invoking(s => s.Sessions()).Should().Throw<AgentSessionsException>();
            asks.Look().Should().BeEmpty();
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    /// <summary>As much of OpenCode's API as is asked: a session at rest, and one whose helper asks and needs a permission.</summary>
    private async Task<WebApplication> OpenCodeListens()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        app.Run(async context =>
        {
            var expected = "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("opencode:secret"));
            var answer = context.Request.Headers.Authorization != expected ? null : context.Request.Path.Value switch
            {
                "/api/session/active" => """{"data":{"helper":{"type":"running"},"gone":{"type":"running"}}}""",
                "/api/session" when context.Request.QueryString.Value!.Contains("parentID=null") => $$"""{"data":[{{Info("rests", idle: Now)}}]}""",
                "/api/session/helper" => """{"data":{"id":"helper","parentID":"root"}}""",
                "/api/session/root" => $$"""{"data":{{Info("root")}} }""",
                "/api/session/helper/form" => $$"""{"data":[{{(_said.Count == 0 ? Question : "")}}]}""",
                "/api/session/helper/permission" => """{"data":[{"id":"per1"}]}""",
                _ => null,
            };
            if (context.Request.Method == "POST")
            {
                context.Response.StatusCode = _said.Count == 0 ? 204 : 409;
                if (_said.Count == 0)
                {
                    using var body = new StreamReader(context.Request.Body);
                    var path = context.Request.Path.Value!.Split('/');
                    _said.Add($"{path[3]} {path[5]} {await body.ReadToEndAsync()}");
                }

                return;
            }

            context.Response.StatusCode = answer is null ? 404 : 200;
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsync(answer ?? "{}");
        });
        await app.StartAsync();
        return app;
    }

    private sealed class Clock : TimeProvider
    {
        private DateTimeOffset _now = DateTimeOffset.FromUnixTimeMilliseconds(Now);

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(int seconds) => _now += TimeSpan.FromSeconds(seconds);
    }
}
