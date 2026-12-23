using System.Text.Json.Nodes;

namespace DeskDash.Core.Platform;

/// <summary>How much of the limits of the Claude plan is used, as Claude Code on this computer says it.</summary>
public interface IClaudeLimitsSource
{
    /// <summary>
    /// Asks for the limits now; may take a few seconds. Throws <see cref="ClaudeLimitsException"/> when there is no
    /// answer this time; what the user has to set up is no exception but the answer's <see cref="ClaudeLimits.Problem"/>.
    /// </summary>
    ClaudeLimits Read();
}

/// <summary>No usable answer this time; the message says why, for the log.</summary>
public sealed class ClaudeLimitsException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Why there are no limits.</summary>
public enum ClaudeProblem
{
    /// <summary>There is no Claude Code on this computer.</summary>
    NotInstalled,

    /// <summary>Claude Code is not signed in to a plan with limits (not at all, or with an API key).</summary>
    NoPlan,

    /// <summary>It gave no answer, and there is no earlier one to show; the reason is in the log.</summary>
    NoAnswer,
}

/// <param name="Used">Percent of the limit used, 0 to 100; null when not known now.</param>
/// <param name="ResetsAt">When it starts again from 0; null when the window has not started.</param>
public sealed record ClaudeWindow(double? Used, DateTimeOffset? ResetsAt);

/// <param name="FiveHour">The limit of 5 hours; null when the plan has none (a verified Ultra account).</param>
/// <param name="SevenDay">The limit of 7 days, for all models; null when the plan has none (Enterprise paid by usage).</param>
public sealed record ClaudeLimits(ClaudeWindow? FiveHour, ClaudeWindow? SevenDay, ClaudeProblem? Problem = null)
{
    public static ClaudeLimits Without(ClaudeProblem problem) => new(null, null, problem);

    /// <summary>
    /// The limits at a later time: a window that has started again since is not known until the next reading (its old
    /// percentage would be wrong, and Claude may be in use already).
    /// </summary>
    public ClaudeLimits At(DateTimeOffset now) => this with { FiveHour = Current(FiveHour, now), SevenDay = Current(SevenDay, now) };

    /// <summary>When the first of the windows starts again; null when none is running.</summary>
    public DateTimeOffset? NextReset => new[] { FiveHour?.ResetsAt, SevenDay?.ResetsAt }.Min();

    /// <summary>The value of claude.limits; times are Unix seconds.</summary>
    public JsonObject ToJson() => new()
    {
        ["fiveHour"] = Json(FiveHour),
        ["sevenDay"] = Json(SevenDay),
        ["problem"] = Problem switch
        {
            ClaudeProblem.NotInstalled => "notInstalled",
            ClaudeProblem.NoPlan => "noPlan",
            ClaudeProblem.NoAnswer => "noAnswer",
            _ => null,
        },
    };

    private static ClaudeWindow? Current(ClaudeWindow? window, DateTimeOffset now) => window?.ResetsAt <= now ? new(null, null) : window;

    private static JsonObject? Json(ClaudeWindow? window) => window is null
        ? null
        : new JsonObject { ["used"] = window.Used is { } used ? Math.Round(used) : null, ["resetsAt"] = window.ResetsAt?.ToUnixTimeSeconds() };
}
