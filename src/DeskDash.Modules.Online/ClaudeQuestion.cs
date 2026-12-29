using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// What Claude Code sends through <see cref="ClaudeCodeHook"/> when it asks the user something or to be allowed a tool, and
/// how it takes the answer.
/// </summary>
public sealed class ClaudeQuestion
{
    /// <summary>The tool Claude asks with.</summary>
    public const string Tool = "AskUserQuestion";

    /// <summary>Its yes also chooses how Claude goes on, which only its own window can: left to the PC.</summary>
    private const string PlanTool = "ExitPlanMode";

    private readonly JsonObject _input;

    private ClaudeQuestion(JsonObject input, string session, string? folder, IReadOnlyList<AgentAskQuestion> questions, AgentAskPermission? permission = null)
    {
        _input = input;
        Session = session;
        Folder = folder;
        Questions = questions;
        Permission = permission;
    }

    /// <summary>The session's id in ai.sessions.</summary>
    public string Session { get; }

    public string? Folder { get; }

    public IReadOnlyList<AgentAskQuestion> Questions { get; }

    /// <summary>What it wants to do; null for a question.</summary>
    public AgentAskPermission? Permission { get; }

    /// <summary>Null for what a device can't answer: a question without answers to choose, a plan, or more than it can show.</summary>
    public static ClaudeQuestion? Read(ReadOnlySpan<byte> body)
    {
        try
        {
            if (JsonNode.Parse(body) is not JsonObject sent
                || Text(sent["hook_event_name"]) != "PermissionRequest"
                || Text(sent["tool_name"]) is not { } tool
                || Text(sent["session_id"]) is not { } session
                || sent["tool_input"] is not JsonObject input)
            {
                return null;
            }

            var id = AgentSession.IdOf("claude", session);
            var folder = ClaudeCodeSessions.Folder(Text(sent["cwd"]));
            if (tool != Tool)
            {
                var (title, what, why) = Wanted(tool, input);
                return tool != PlanTool && AgentAskPermission.Of(what, why) is { } permission
                    ? new ClaudeQuestion(input, id, folder, AgentAskPermission.Question(title), permission)
                    : null;
            }

            if (input["questions"] is not JsonArray { Count: > 0 } asked)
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

            return new ClaudeQuestion(input, id, folder, questions);
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException)
        {
            return null;
        }
    }

    private static (string Title, string What, string? Why) Wanted(string tool, JsonObject given)
    {
        var input = JsonSerializer.SerializeToElement(given);
        var why = Text(given["description"]);
        return tool switch
        {
            // Without the command there is nothing that says what would run.
            "Bash" or "PowerShell" or "Monitor" => ("Run this command?", Text(given["command"]) is { } command ? PermissionText.Lines(command, PermissionText.Fields(input, "command", "description", "timeout")) : "", why),
            "Write" => ("Write this file?", File(), why),
            "Edit" or "MultiEdit" or "NotebookEdit" => ("Change this file?", File(), why),
            "WebFetch" => ("Open this page?", PermissionText.Fields(input), null),
            _ when tool.Split("__") is ["mcp", var server, .. { Length: > 0 } name] => ($"Use {string.Join("__", name)} of {server}?", All(), null),
            _ => ($"Use {tool}?", All(), null),
        };

        string File() => PermissionText.Lines(Text(given["file_path"]) ?? Text(given["notebook_path"]), PermissionText.Fields(input, "file_path", "notebook_path"));

        string All() => PermissionText.Fields(input) is { Length: > 0 } fields ? fields : tool;
    }

    /// <summary>What Claude Code is told: go on, with these answers, or stop.</summary>
    public JsonObject Answered(IReadOnlyList<IReadOnlyList<string>> chosen)
    {
        if (Permission is not null)
        {
            return Decided(AgentAskPermission.IsAllowed(chosen)
                ? new JsonObject { ["behavior"] = "allow" }
                : new JsonObject { ["behavior"] = "deny", ["message"] = "The user denied this.", ["interrupt"] = true });
        }

        var input = (JsonObject)_input.DeepClone();
        var answers = new JsonObject();
        foreach (var (question, labels) in Questions.Zip(chosen))
        {
            answers[question.Question] = string.Join(", ", labels);
        }

        input["answers"] = answers;
        return Decided(new JsonObject { ["behavior"] = "allow", ["updatedInput"] = input });
    }

    private static JsonObject Decided(JsonObject decision) => new()
    {
        ["hookSpecificOutput"] = new JsonObject { ["hookEventName"] = "PermissionRequest", ["decision"] = decision },
    };

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;
}
