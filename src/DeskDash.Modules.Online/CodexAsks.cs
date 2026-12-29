using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The questions of Codex and what it asks to be allowed, from its server (<see cref="CodexServer"/>), and their answers. Two kinds: those it goes on
/// without (<see cref="CodexQuestions"/>), answered with a message, and those it stands still for, answered as one of its own
/// windows would. Nothing is written to Codex's settings. A question to answer in words, or with a secret, is left to the PC,
/// and so is a permission that does not say all it is for.
/// </summary>
public sealed class CodexAsks(TimeProvider time, Func<IReadOnlyList<CodexThread>?> threads, Func<string, string, bool> say, Func<string, JsonElement, object, bool> respond, Func<bool> hasWindow)
    : IAgentAskSource
{
    private const string App = "codex";

    private static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(1);

    private readonly Lock _gate = new();

    /// <summary>What the asks of the last look are about, by their ids.</summary>
    private Dictionary<string, Asked> _asked = [];

    /// <summary>Answered from here: Codex shows the answer only when it comes to read it.</summary>
    private readonly HashSet<string> _answered = [];
    private DateTimeOffset _next;

    public CodexAsks(TimeProvider time, CodexServer server)
        : this(time, () => server.Threads(withQuestions: true), server.Say, server.Respond, CodexServer.HasWindow)
    {
    }

    public IReadOnlyList<AgentAsk> Look()
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            if (now >= _next || _next - now > CodexSessions.RetryAfter)
            {
                try
                {
                    Ask(now);
                }
                catch (AgentSessionsException)
                {
                    // Said in the log for the list of sessions, which asks the same server.
                    _asked = [];
                    _next = now + CodexSessions.RetryAfter;
                }
            }

            return [.. _asked.Values.Select(a => a.Ask).Where(a => !_answered.Contains(a.Id))];
        }
    }

    private void Ask(DateTimeOffset now)
    {
        _asked = CodexServer.WithWindow(threads() ?? [], hasWindow).Where(t => t.IsSession).SelectMany(t => AsksOf(t, now)).DistinctBy(a => a.Ask.Id).ToDictionary(a => a.Ask.Id);
        _next = now + LookEvery;
    }

    public AgentAnswerResult Answer(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>> answers)
    {
        lock (_gate)
        {
            // As it is now: it may have been answered on the PC a moment ago.
            Ask(time.GetUtcNow());
            if (_answered.Contains(ask.Id) || !_asked.TryGetValue(ask.Id, out var asked))
            {
                return AgentAnswerResult.Gone;
            }

            if (!asked.Send(answers))
            {
                return AgentAnswerResult.Gone;
            }

            _answered.Add(ask.Id);
            return AgentAnswerResult.Taken;
        }
    }

    private IEnumerable<Asked> AsksOf(CodexThread open, DateTimeOffset now)
    {
        var own = Text(open.Thread, "id")!;
        AgentAsk Ask(string what, DateTimeOffset at, IReadOnlyList<AgentAskQuestion> questions, AgentAskPermission? permission = null) => new(
            AgentSession.IdOf(App, $"{own} {what}"), App, AgentSession.IdOf(App, own), ClaudeCodeSessions.Folder(Text(open.Thread, "cwd")), at, questions, permission);

        foreach (var message in open.Unanswered.Where(m => m.Questions.All(q => q.Options is { Count: > 0 })))
        {
            var left = string.Join(',', message.Questions.Select(q => q.Index));
            yield return new Asked(
                Ask($"{message.ItemId} {left}", message.AtMs is { } at ? DateTimeOffset.FromUnixTimeMilliseconds(at) : now,
                    [.. message.Questions.Select(q => new AgentAskQuestion(q.Title, null, false, [.. q.Options!.Distinct().Select(o => new AgentAskOption(o, null))]))]),
                answers => say(own, CodexQuestions.Reply(message.ItemId, message.Questions.Zip(answers, (q, a) => (q, a[0])))));
        }

        foreach (var held in open.Held ?? [])
        {
            if (Object(held.Message, "params") is not { } asked)
            {
                continue;
            }

            var item = Text(asked, "itemId") ?? "";
            if (Text(held.Message, "method") == CodexServer.QuestionRequest)
            {
                if (HeldQuestions(asked) is { } questions)
                {
                    yield return new Asked(Ask(item, now, [.. questions.Select(q => q.Question)]), answers => respond(own, held.Message, new
                    {
                        answers = questions.Zip(answers).ToDictionary(p => p.First.Id, p => new { answers = p.Second }),
                    }));
                }
            }
            else if (Wanted(held, asked, Text(open.Thread, "cwd")) is var (title, permission))
            {
                var at = Number(asked, "startedAtMs") is { } ms and > 0 and < 253402300800000 ? DateTimeOffset.FromUnixTimeMilliseconds((long)ms) : now;
                yield return new Asked(
                    Ask($"{item} {Text(asked, "approvalId")} {held.Message.GetProperty("id").GetRawText()}", at, AgentAskPermission.Question(title), permission),
                    // "cancel" is the No of its own window: Codex stops and waits. A plain "decline" it does not always take.
                    answers => respond(own, held.Message, new { decision = AgentAskPermission.IsAllowed(answers) ? "accept" : "cancel" }));
            }
        }
    }

    /// <summary>Null when it can't be told whole, or a plain yes and no are not what Codex takes.</summary>
    private static (string Title, AgentAskPermission Permission)? Wanted(CodexRequest held, JsonElement asked, string? folder)
    {
        string title;
        string? what;
        if (Text(held.Message, "method") == CodexServer.FilesRequest)
        {
            if (held.Item is not { } item || !item.TryGetProperty("changes", out var changes) || changes.ValueKind != JsonValueKind.Array
                || changes.EnumerateArray().Any(c => Text(c, "path") is null || Text(c, "diff") is null))
            {
                return null;
            }

            title = changes.GetArrayLength() == 1 ? "Change this file?" : "Change these files?";
            what = PermissionText.Lines(
            [
                .. changes.EnumerateArray().Select(c => PermissionText.Lines(
                    $"{(Object(c, "kind") is { } kind ? Text(kind, "type") : null) ?? "change"} {Text(c, "path")}{(Object(c, "kind") is { } moved && Text(moved, "move_path") is { } to ? $" → {to}" : "")}",
                    Text(c, "diff"))),
                Text(asked, "grantRoot") is { } root ? $"And whatever else it writes in {root}" : null,
            ]);
        }
        else
        {
            // Another kind types into a command that runs already, or needs more than a device can tell.
            if (Text(asked, "kind") is not (null or "command") || (asked.TryGetProperty("availableDecisions", out var offered) && offered.ValueKind == JsonValueKind.Array
                && !(Offers(offered, "accept") && Offers(offered, "cancel"))))
            {
                return null;
            }

            var network = Object(asked, "networkApprovalContext");
            if (Text(asked, "command") is not { } command && network is null)
            {
                return null;
            }

            title = network is null ? "Run this command?" : "Let it connect?";
            what = PermissionText.Lines(
                network is { } to ? $"{Text(to, "protocol")} {Text(to, "host")}" : null,
                Text(asked, "command") is { } run ? Plain(run, asked) : null,
                Text(asked, "cwd") is { } cwd && cwd != folder ? $"in {cwd}" : null,
                Object(asked, "additionalPermissions") is { } more ? $"with {more.GetRawText()}" : null);
        }

        return AgentAskPermission.Of(what, Text(asked, "reason")) is { } permission ? (title, permission) : null;

        static bool Offers(JsonElement offered, string decision) => offered.EnumerateArray().Any(o => o.ValueKind == JsonValueKind.String && o.GetString() == decision);
    }

    /// <summary>The command without the PowerShell it is run with, when that is all there is around it.</summary>
    private static string Plain(string command, JsonElement asked)
    {
        if (asked.TryGetProperty("commandActions", out var actions) && actions.ValueKind == JsonValueKind.Array && actions.GetArrayLength() == 1 && Text(actions[0], "command") is { } inner
            && command.EndsWith($" -Command '{inner}'", StringComparison.Ordinal))
        {
            var shell = command[..^$" -Command '{inner}'".Length].Trim('"');
            if (!shell.Contains('"') && Path.GetFileName(shell).ToLowerInvariant() is "powershell.exe" or "pwsh.exe")
            {
                return inner;
            }
        }

        return command;
    }

    private static List<(string Id, AgentAskQuestion Question)>? HeldQuestions(JsonElement asked)
    {
        if (!asked.TryGetProperty("questions", out var listed) || listed.ValueKind != JsonValueKind.Array || listed.GetArrayLength() == 0)
        {
            return null;
        }

        var questions = new List<(string, AgentAskQuestion)>();
        foreach (var one in listed.EnumerateArray())
        {
            if (Text(one, "id") is not { } id || Text(one, "question") is not { } question || (one.TryGetProperty("isSecret", out var secret) && secret.ValueKind == JsonValueKind.True)
                || !one.TryGetProperty("options", out var options) || options.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            List<AgentAskOption> choices = [.. options.EnumerateArray()
                .Where(o => Text(o, "label") is { Length: > 0 })
                .Select(o => new AgentAskOption(Text(o, "label")!, Text(o, "description") is { Length: > 0 } description ? description : null))
                .DistinctBy(o => o.Label)];
            if (choices.Count == 0)
            {
                return null;
            }

            questions.Add((id, new AgentAskQuestion(question, Text(one, "header") is { Length: > 0 } header ? header : null, false, choices)));
        }

        return questions;
    }

    /// <param name="Send">Gives Codex the answers; false when it does not wait for them any more.</param>
    private sealed record Asked(AgentAsk Ask, Func<IReadOnlyList<IReadOnlyList<string>>, bool> Send);
}
