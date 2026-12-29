using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>What Claude Code sends through <see cref="ClaudeCodeHook"/> when it asks the user something, and how it takes the answer.</summary>
public sealed class ClaudeQuestion
{
    /// <summary>The tool Claude asks with.</summary>
    public const string Tool = "AskUserQuestion";

    private readonly JsonObject _input;

    private ClaudeQuestion(JsonObject input, string session, string? folder, IReadOnlyList<AgentAskQuestion> questions)
    {
        _input = input;
        Session = session;
        Folder = folder;
        Questions = questions;
    }

    /// <summary>The session's id in ai.sessions.</summary>
    public string Session { get; }

    public string? Folder { get; }

    public IReadOnlyList<AgentAskQuestion> Questions { get; }

    /// <summary>Null for anything but questions with answers to choose.</summary>
    public static ClaudeQuestion? Read(ReadOnlySpan<byte> body)
    {
        try
        {
            if (JsonNode.Parse(body) is not JsonObject sent
                || Text(sent["hook_event_name"]) != "PermissionRequest"
                || Text(sent["tool_name"]) != Tool
                || Text(sent["session_id"]) is not { } session
                || sent["tool_input"] is not JsonObject input
                || input["questions"] is not JsonArray { Count: > 0 } asked)
            {
                return null;
            }

            var questions = new List<AgentAskQuestion>();
            foreach (var one in asked)
            {
                if (one is not JsonObject || Text(one["question"]) is not { } question || one["options"] is not JsonArray { Count: > 0 } listed)
                {
                    return null;
                }

                var options = listed.OfType<JsonObject>()
                    .Where(o => Text(o["label"]) is not null)
                    .Select(o => new AgentAskOption(Text(o["label"])!, Text(o["description"])))
                    .ToList();
                if (options.Count != listed.Count)
                {
                    return null;
                }

                questions.Add(new AgentAskQuestion(question, Text(one["header"]), one["multiSelect"] is JsonValue many && many.TryGetValue<bool>(out var multiple) && multiple, options));
            }

            return new ClaudeQuestion(input, AgentSession.IdOf("claude", session), ClaudeCodeSessions.Folder(Text(sent["cwd"])), questions);
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException)
        {
            return null;
        }
    }

    /// <summary>What Claude Code is told: go on, with these answers.</summary>
    public JsonObject Answered(IReadOnlyList<IReadOnlyList<string>> chosen)
    {
        var input = (JsonObject)_input.DeepClone();
        var answers = new JsonObject();
        foreach (var (question, labels) in Questions.Zip(chosen))
        {
            answers[question.Question] = string.Join(", ", labels);
        }

        input["answers"] = answers;
        return new JsonObject
        {
            ["hookSpecificOutput"] = new JsonObject
            {
                ["hookEventName"] = "PermissionRequest",
                ["decision"] = new JsonObject { ["behavior"] = "allow", ["updatedInput"] = input },
            },
        };
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;
}
