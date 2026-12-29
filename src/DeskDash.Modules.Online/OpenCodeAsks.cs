using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The questions of OpenCode, which are forms on its server (<see cref="OpenCodeServer"/>), what it asks to be allowed, and
/// the answers. A form with anything but answers to choose is left to the PC, and so is a permission that does not say all
/// it is for.
/// </summary>
public sealed class OpenCodeAsks(
    TimeProvider time,
    Func<IReadOnlyList<OpenCodeSession>?> sessions,
    Func<string, string, IReadOnlyDictionary<string, object>, AgentAnswerResult> reply,
    Func<string, string, bool, AgentAnswerResult> decide)
    : IAgentAskSource
{
    private const string App = "opencode";

    private readonly Lock _gate = new();

    /// <summary>What the asks of the last look are about, by their ids.</summary>
    private Dictionary<string, Asked> _asked = [];

    public OpenCodeAsks(TimeProvider time, OpenCodeServer server)
        : this(time, server.Sessions, server.Reply, server.Decide)
    {
    }

    public IReadOnlyList<AgentAsk> Look()
    {
        IReadOnlyList<OpenCodeSession> all;
        try
        {
            all = sessions() ?? [];
        }
        catch (AgentSessionsException)
        {
            // Said in the log for the list of sessions, which asks the same server.
            all = [];
        }

        lock (_gate)
        {
            _asked = all.SelectMany(s => s.Forms.Select(f => Read(s.Info, f)).Concat(s.Permissions.Select(p => Read(s.Info, p))))
                .OfType<Asked>().DistinctBy(a => a.Ask.Id).ToDictionary(a => a.Ask.Id);
            return [.. _asked.Values.Select(a => a.Ask)];
        }
    }

    public AgentAnswerResult Answer(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>> answers)
    {
        Asked? asked;
        lock (_gate)
        {
            if (!_asked.TryGetValue(ask.Id, out asked))
            {
                return AgentAnswerResult.Gone;
            }
        }

        return asked.Send(answers);
    }

    private AgentAsk Ask(JsonElement session, string id, IReadOnlyList<AgentAskQuestion> questions, AgentAskPermission? permission = null) => new(
        AgentSession.IdOf(App, id), App, AgentSession.IdOf(App, Text(session, "id")!), OpenCodeSessions.FolderOf(session), time.GetUtcNow(), questions, permission);

    private Asked? Read(JsonElement session, OpenCodePermission permission)
    {
        var request = permission.Request;
        if (Text(request, "id") is not { } id || Text(request, "sessionID") is not { } owner || Text(request, "action") is not { } action)
        {
            return null;
        }

        var input = permission.Tool is { } tool && Object(tool, "state") is { } state ? Object(state, "input") : null;
        var resources = request.TryGetProperty("resources", out var listed) && listed.ValueKind == JsonValueKind.Array
            ? string.Join('\n', listed.EnumerateArray().Where(r => r.ValueKind == JsonValueKind.String).Select(r => r.GetString()))
            : null;
        var (title, what) = action switch
        {
            // What it lists itself are the parts of the command, without the signs between them.
            "shell" or "bash" => ("Run this command?", input is { } run && Text(run, "command") is { } command ? PermissionText.Lines(command, PermissionText.Fields(run, "command", "description", "timeout")) : null),
            "edit" => ("Change these files?", Patches(request) ?? (input is { } change ? PermissionText.Fields(change) : null)),
            _ => ($"Allow {action}?", PermissionText.Lines(resources, input is { } given ? PermissionText.Fields(given) : null)),
        };
        return AgentAskPermission.Of(what, Text(request, "message") ?? (input is { } about ? Text(about, "description") : null)) is { } wanted
            ? new Asked(Ask(session, id, AgentAskPermission.Question(title), wanted), answers => decide(owner, id, AgentAskPermission.IsAllowed(answers)))
            : null;
    }

    /// <summary>Null when one of the files comes without its change.</summary>
    private static string? Patches(JsonElement request) =>
        Object(request, "metadata") is { } metadata && metadata.TryGetProperty("files", out var files) && files.ValueKind == JsonValueKind.Array && files.GetArrayLength() > 0
        && files.EnumerateArray().All(f => Text(f, "patch") is { Length: > 0 })
            ? PermissionText.Lines([.. files.EnumerateArray().Select(f => Text(f, "patch"))])
            : null;

    private Asked? Read(JsonElement session, JsonElement form)
    {
        // The session of the form may be a helper: the answer goes there, but the user knows the one it works for.
        if (Text(form, "id") is not { } id || Text(form, "sessionID") is not { } owner || !form.TryGetProperty("fields", out var listed) || listed.ValueKind != JsonValueKind.Array || listed.GetArrayLength() == 0)
        {
            return null;
        }

        var fields = new List<Field>();
        var questions = new List<AgentAskQuestion>();
        foreach (var one in listed.EnumerateArray())
        {
            var multiple = Text(one, "type") == "multiselect";
            if (Text(one, "key") is not { } key || (!multiple && Text(one, "type") != "string") || (Text(one, "description") ?? Text(one, "title")) is not { } question
                || one.TryGetProperty("when", out _) || !one.TryGetProperty("options", out var options) || options.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            var values = new Dictionary<string, string>();
            var choices = new List<AgentAskOption>();
            foreach (var option in options.EnumerateArray())
            {
                if (Text(option, "value") is { } value && (Text(option, "label") ?? value) is { Length: > 0 } label && values.TryAdd(label, value))
                {
                    choices.Add(new AgentAskOption(label, Text(option, "description") is { Length: > 0 } description ? description : null));
                }
            }

            if (choices.Count == 0)
            {
                return null;
            }

            fields.Add(new Field(key, multiple, values));
            questions.Add(new AgentAskQuestion(question, Text(one, "description") is null ? null : Text(one, "title"), multiple, choices));
        }

        return new Asked(Ask(session, id, questions), answers => reply(owner, id, fields.Zip(answers).ToDictionary(
            p => p.First.Key,
            p => p.First.Multiple ? p.Second.Select(label => p.First.Values[label]).ToArray() : (object)p.First.Values[p.Second[0]])));
    }

    /// <param name="Send">Gives OpenCode the answers.</param>
    private sealed record Asked(AgentAsk Ask, Func<IReadOnlyList<IReadOnlyList<string>>, AgentAnswerResult> Send);

    /// <param name="Values">What to send for each label.</param>
    private sealed record Field(string Key, bool Multiple, IReadOnlyDictionary<string, string> Values);
}
