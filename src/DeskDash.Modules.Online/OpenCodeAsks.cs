using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The questions of OpenCode, which are forms on its server (<see cref="OpenCodeServer"/>), and their answers. A form with
/// anything but answers to choose is left to the PC.
/// </summary>
public sealed class OpenCodeAsks(TimeProvider time, Func<IReadOnlyList<OpenCodeSession>?> sessions, Func<string, string, IReadOnlyDictionary<string, object>, AgentAnswerResult> reply)
    : IAgentAskSource
{
    private const string App = "opencode";

    private readonly Lock _gate = new();
    private Dictionary<string, Form> _forms = [];

    public OpenCodeAsks(TimeProvider time, OpenCodeServer server)
        : this(time, server.Sessions, server.Reply)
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
            _forms = all.SelectMany(s => s.Forms.Select(f => Read(s.Info, f))).OfType<Form>().DistinctBy(f => f.Ask.Id).ToDictionary(f => f.Ask.Id);
            return [.. _forms.Values.Select(f => f.Ask)];
        }
    }

    public AgentAnswerResult Answer(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>> answers)
    {
        Form? form;
        lock (_gate)
        {
            if (!_forms.TryGetValue(ask.Id, out form))
            {
                return AgentAnswerResult.Gone;
            }
        }

        return reply(form.SessionId, form.Id, form.Fields.Zip(answers).ToDictionary(
            p => p.First.Key,
            p => p.First.Multiple ? p.Second.Select(label => p.First.Values[label]).ToArray() : (object)p.First.Values[p.Second[0]]));
    }

    private Form? Read(JsonElement session, JsonElement form)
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

        var ask = new AgentAsk(AgentSession.IdOf(App, id), App, AgentSession.IdOf(App, Text(session, "id")!), OpenCodeSessions.FolderOf(session), time.GetUtcNow(), questions);
        return new Form(ask, owner, id, fields);
    }

    private sealed record Form(AgentAsk Ask, string SessionId, string Id, IReadOnlyList<Field> Fields);

    /// <param name="Values">What to send for each label.</param>
    private sealed record Field(string Key, bool Multiple, IReadOnlyDictionary<string, string> Values);
}
