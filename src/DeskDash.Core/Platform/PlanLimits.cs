using System.Text.Json.Nodes;

namespace DeskDash.Core.Platform;

/// <summary>How much of the limits of the user's plan of an AI service is used, as its own program on this computer says it.</summary>
public interface IPlanLimitsSource
{
    /// <summary>
    /// Asks for the limits now; may take a few seconds. Throws <see cref="PlanLimitsException"/> when there is no
    /// answer this time; what the user has to set up is no exception but the answer's <see cref="PlanLimits.Problem"/>.
    /// </summary>
    PlanLimits Read();
}

/// <summary>The Claude plan, from Claude Code.</summary>
public interface IClaudeLimitsSource : IPlanLimitsSource;

/// <summary>The ChatGPT plan's limits of Codex, from the Codex CLI.</summary>
public interface ICodexLimitsSource : IPlanLimitsSource;

/// <summary>The OpenCode Go plan, from OpenCode.</summary>
public interface IOpenCodeLimitsSource : IPlanLimitsSource;

/// <summary>No usable answer this time; the message says why, for the log.</summary>
public sealed class PlanLimitsException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Why there are no limits.</summary>
public enum PlanProblem
{
    /// <summary>The service's program is not on this computer.</summary>
    NotInstalled,

    /// <summary>The program is not signed in to a plan with limits (not at all, or with an API key).</summary>
    NoPlan,

    /// <summary>The program is too old to know the question.</summary>
    Outdated,

    /// <summary>It gave no answer, and there is no earlier one to show; the reason is in the log.</summary>
    NoAnswer,
}

/// <param name="Minutes">How long the limit runs before it starts again: 300 for 5 hours; null when not said.</param>
/// <param name="Used">Percent of the limit used, 0 to 100; null when not known now.</param>
/// <param name="ResetsAt">When it starts again from 0; null when the window has not started.</param>
public sealed record LimitWindow(int? Minutes, double? Used, DateTimeOffset? ResetsAt)
{
    public const int FiveHours = 5 * 60;
    public const int SevenDays = 7 * 24 * 60;
    public const int ThirtyDays = 30 * 24 * 60;

    /// <summary>Whether it is the limit of this length; a service may say a minute more or less.</summary>
    public bool Lasts(int minutes) => Minutes is { } own && Math.Abs(own - minutes) <= minutes / 20;
}

/// <summary>The limits a plan has: up to three (OpenCode Go), one (a verified Ultra account, a free Codex) or none (paid by usage).</summary>
/// <param name="First">The shortest one, or the only one.</param>
/// <param name="Second">A longer one; null when the plan has no second.</param>
/// <param name="Third">The longest one; null when the plan has no third.</param>
public sealed record PlanLimits(LimitWindow? First, LimitWindow? Second = null, LimitWindow? Third = null, PlanProblem? Problem = null)
{
    public static PlanLimits Without(PlanProblem problem) => new(null, Problem: problem);

    private IEnumerable<LimitWindow> Windows => new[] { First, Second, Third }.OfType<LimitWindow>();

    /// <summary>
    /// The limits at a later time: a window that has started again since is not known until the next reading (its old
    /// percentage would be wrong, and the service may be in use already).
    /// </summary>
    public PlanLimits At(DateTimeOffset now) =>
        this with { First = Current(First, now), Second = Current(Second, now), Third = Current(Third, now) };

    /// <summary>When the first of the windows starts again; null when none is running.</summary>
    public DateTimeOffset? NextReset => Windows.Min(w => w.ResetsAt);

    /// <summary>Percent used of the limit of this length; null when the plan has none or it is not known.</summary>
    public double? Used(int minutes) => Windows.FirstOrDefault(w => w.Lasts(minutes))?.Used;

    /// <summary>The value of claude.limits, codex.limits and opencode.limits; times are Unix seconds.</summary>
    public JsonObject ToJson() => new()
    {
        ["windows"] = new JsonArray(Windows.Select(Json).ToArray<JsonNode?>()),
        ["problem"] = Problem switch
        {
            PlanProblem.NotInstalled => "notInstalled",
            PlanProblem.NoPlan => "noPlan",
            PlanProblem.Outdated => "outdated",
            PlanProblem.NoAnswer => "noAnswer",
            _ => null,
        },
    };

    private static LimitWindow? Current(LimitWindow? window, DateTimeOffset now) =>
        window?.ResetsAt <= now ? window with { Used = null, ResetsAt = null } : window;

    private static JsonObject Json(LimitWindow window) => new()
    {
        ["minutes"] = window.Minutes,
        ["used"] = window.Used is { } used ? Math.Round(used) : null,
        ["resetsAt"] = window.ResetsAt?.ToUnixTimeSeconds(),
    };
}
