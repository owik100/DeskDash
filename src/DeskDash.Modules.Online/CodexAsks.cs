using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The questions of Codex, from its server (<see cref="CodexServer"/>), and their answers. Two kinds: those it goes on
/// without (<see cref="CodexQuestions"/>), answered with a message, and those it stands still for, answered as one of its own
/// windows would. Nothing is written to Codex's settings. A question to answer in words, or with a secret, is left to the PC.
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

            var taken = asked.Message is { } message
                ? say(asked.ThreadId, CodexQuestions.Reply(message.ItemId, message.Questions.Zip(answers, (q, a) => (q, a[0]))))
                : respond(asked.ThreadId, asked.Held!.Value, new
                {
                    answers = asked.QuestionIds!.Zip(answers).ToDictionary(p => p.First, p => new { answers = p.Second }),
                });
            if (!taken)
            {
                return AgentAnswerResult.Gone;
            }

            _answered.Add(ask.Id);
            return AgentAnswerResult.Taken;
        }
    }

    private static IEnumerable<Asked> AsksOf(CodexThread open, DateTimeOffset now)
    {
        var own = Text(open.Thread, "id")!;
        AgentAsk Ask(string what, DateTimeOffset at, IReadOnlyList<AgentAskQuestion> questions) => new(
            AgentSession.IdOf(App, $"{own} {what}"), App, AgentSession.IdOf(App, own), ClaudeCodeSessions.Folder(Text(open.Thread, "cwd")), at, questions);

        foreach (var message in open.Unanswered.Where(m => m.Questions.All(q => q.Options is { Count: > 0 })))
        {
            var left = string.Join(',', message.Questions.Select(q => q.Index));
            yield return new Asked(
                Ask($"{message.ItemId} {left}", message.AtMs is { } at ? DateTimeOffset.FromUnixTimeMilliseconds(at) : now,
                    [.. message.Questions.Select(q => new AgentAskQuestion(q.Title, null, false, [.. q.Options!.Distinct().Select(o => new AgentAskOption(o, null))]))]),
                own, message, null, null);
        }

        if (open.Held is { } held && Object(held, "params") is { } asked && HeldQuestions(asked) is { } questions)
        {
            yield return new Asked(Ask(Text(asked, "itemId") ?? "", now, [.. questions.Select(q => q.Question)]), own, null, held, [.. questions.Select(q => q.Id)]);
        }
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

    /// <param name="Message">Of a question Codex goes on without; else <paramref name="Held"/>, the request it waits with.</param>
    private sealed record Asked(AgentAsk Ask, string ThreadId, CodexAskingMessage? Message, JsonElement? Held, IReadOnlyList<string>? QuestionIds);
}
