using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The limits of the OpenCode Go plan from OpenCode itself: its "api" command starts a server of its own for one question,
/// writes the answer and ends. No session is started and no model is called. OpenCode asks its Console with its own
/// sign-in; DeskDash never sees or reads that sign-in, only the percentages and the times.
/// <para>
/// The question is named experimental and known from OpenCode 2.2.0 on. The answer has the names of the limits, not how
/// long they run; the lengths here are those of the plan's description. The monthly one runs by the calendar.
/// </para>
/// </summary>
public sealed class OpenCodeLimits : IOpenCodeLimitsSource
{
    private const string Operation = "experimental.usage.limits";

    /// <summary>The longest part of an error worth a line of the log.</summary>
    private const int ErrorLength = 200;

    private static readonly ProgramQuestion Question = new()
    {
        Program = "OpenCode",
        // Standalone: the server that may run already can be of an older version.
        Arguments = ["api", "--standalone", Operation],
        // Updating itself is for when the user runs it.
        Settings = [("OPENCODE_DISABLE_AUTOUPDATE", "1")],
        // It waits up to 15 s for its Console, after starting its server.
        Timeout = TimeSpan.FromSeconds(25),
        ReadAll = ReadAnswer,
    };

    public PlanLimits Read() => Question.Ask(InstalledProgram.Find(
        "opencode", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".opencode", "bin")));

    /// <summary>All that OpenCode wrote: the answer, or in its errors why there is none.</summary>
    public static PlanLimits ReadAnswer(string output, string errors)
    {
        // A notice may come before the answer.
        var start = output.IndexOf('{', StringComparison.Ordinal);
        try
        {
            using var document = JsonDocument.Parse(start < 0 ? "null" : output[start..]);
            if (document.RootElement.ValueKind == JsonValueKind.Object && document.RootElement.TryGetProperty("data", out var data))
            {
                return data.ValueKind == JsonValueKind.Null
                    ? PlanLimits.Without(PlanProblem.NoPlan)
                    // No "go": signed in, but without that plan.
                    : Object(data, "go") is { } go ? Limits(go) : new PlanLimits(null);
            }
        }
        catch (JsonException)
        {
            // Said below.
        }

        if (Unknown(output) || Unknown(errors))
        {
            return PlanLimits.Without(PlanProblem.Outdated);
        }

        var words = (string.IsNullOrWhiteSpace(errors) ? output : errors).Trim();
        throw new PlanLimitsException(words.Length == 0
            ? "OpenCode closed without an answer."
            : $"OpenCode did not say the limits ({(words.Length > ErrorLength ? words[..ErrorLength] + "…" : words)}).");
    }

    /// <summary>2.0 and 2.1 do not know the operation, 1.x not even the command.</summary>
    private static bool Unknown(string words) =>
        words.Contains($"Operation not found: {Operation}", StringComparison.OrdinalIgnoreCase) ||
        words.Contains("Unknown argument", StringComparison.OrdinalIgnoreCase) ||
        words.Contains("Unknown command", StringComparison.OrdinalIgnoreCase);

    private static PlanLimits Limits(JsonElement go)
    {
        LimitWindow?[] known =
        [
            .. new[] { Meter(go, "rolling", LimitWindow.FiveHours), Meter(go, "weekly", LimitWindow.SevenDays), Meter(go, "monthly", LimitWindow.ThirtyDays) }
                .OfType<LimitWindow>(),
        ];
        return new PlanLimits(known.ElementAtOrDefault(0), known.ElementAtOrDefault(1), known.ElementAtOrDefault(2));
    }

    /// <summary>The time is in milliseconds.</summary>
    private static LimitWindow? Meter(JsonElement go, string name, int minutes) => Object(go, name) is not { } meter
        ? null
        : new LimitWindow(
            minutes,
            Number(meter, "percent") is { } used ? Math.Clamp(used, 0, 100) : null,
            Number(meter, "resetsAt") is { } at and > 0 and < 253402300800000 ? DateTimeOffset.FromUnixTimeMilliseconds((long)at) : null);
}
