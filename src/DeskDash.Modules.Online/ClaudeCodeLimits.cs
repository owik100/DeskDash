using System.Globalization;
using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The limits of the Claude plan from Claude Code itself: it is started for a moment without a prompt, asked for what
/// its /usage shows, and closed. No model is called, so nothing of the limits is used up. Claude Code asks Anthropic with
/// its own sign-in; DeskDash never sees or reads that sign-in, only the percentages and the times.
/// <para>
/// The question (get_usage of the Agent SDK's protocol) is marked experimental by Anthropic: a later Claude Code may
/// answer differently, which then comes out as <see cref="PlanLimitsException"/>.
/// </para>
/// </summary>
public sealed class ClaudeCodeLimits : IClaudeLimitsSource
{
    private const string RequestId = "deskdash";

    /// <summary>
    /// No prompt, only questions on its input; the session is not saved, and nothing of the user's setup runs (hooks,
    /// MCP servers, plugins, tools).
    /// </summary>
    private static readonly string[] Arguments =
    [
        "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
        "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "",
    ];

    private static readonly ProgramQuestion Question = new()
    {
        Program = "Claude Code",
        Arguments = Arguments,
        // With an API key Claude Code would leave the plan aside, and its limits with it.
        LeftOut = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"],
        // Updating itself is for when the user runs it.
        Settings = [("DISABLE_AUTOUPDATER", "1")],
        FirstLine = $$$"""{"type":"control_request","request_id":"{{{RequestId}}}","request":{"subtype":"get_usage","skip_behaviors":true}}""",
        Read = line => ReadLine(line) is { } limits ? new ProgramReply(limits) : null,
    };

    public PlanLimits Read() => Question.Ask(InstalledProgram.Find("claude"));

    /// <summary>One line of Claude Code's output: the limits when it is the answer, null when it is something else.</summary>
    public static PlanLimits? ReadLine(string line)
    {
        try
        {
            using var document = JsonDocument.Parse(line);
            if (Text(document.RootElement, "type") != "control_response" ||
                Object(document.RootElement, "response") is not { } answer ||
                Text(answer, "request_id") != RequestId)
            {
                return null;
            }

            if (Text(answer, "subtype") != "success" || Object(answer, "response") is not { } usage)
            {
                throw new PlanLimitsException($"Claude Code did not say the limits ({Text(answer, "error") ?? "no reason given"}). An older version may not know the question.");
            }

            if (usage.TryGetProperty("rate_limits_available", out var available) && available.ValueKind == JsonValueKind.False)
            {
                return PlanLimits.Without(PlanProblem.NoPlan);
            }

            return Object(usage, "rate_limits") is { } limits
                ? Limits(Window(limits, "five_hour", LimitWindow.FiveHours), Window(limits, "seven_day", LimitWindow.SevenDays))
                : throw new PlanLimitsException("Claude Code could not get the limits from Anthropic.");
        }
        catch (JsonException)
        {
            return null; // not a message: a notice of the program or of npm
        }
    }

    /// <summary>The shorter first; the only one first too.</summary>
    private static PlanLimits Limits(LimitWindow? five, LimitWindow? seven) => five is null ? new(seven) : new(five, seven);

    private static LimitWindow? Window(JsonElement limits, string name, int minutes)
    {
        if (Object(limits, name) is not { } window)
        {
            return null; // the plan has no such limit
        }

        double? used = Number(window, "utilization") is { } percent ? Math.Clamp(percent, 0, 100) : null;

        DateTimeOffset? resetsAt = DateTimeOffset.TryParse(Text(window, "resets_at"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : null;
        return new LimitWindow(minutes, used, resetsAt);
    }
}
