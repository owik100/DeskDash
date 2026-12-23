using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The limits of Codex in the user's ChatGPT plan from the Codex CLI itself: its app-server, made for editors, is started
/// for a moment, asked for what its /status shows, and closed. No conversation is started and no model is called. Codex
/// asks OpenAI with its own sign-in; DeskDash never sees or reads that sign-in, only the percentages and the times.
/// <para>
/// How long each limit runs is in the answer: 5 hours and 7 days on some plans, one of 30 days on the free one.
/// </para>
/// </summary>
public sealed class CodexLimits : ICodexLimitsSource
{
    private const int InitializeId = 1;
    private const int LimitsId = 2;

    /// <summary>The longest part of an error worth a line of the log.</summary>
    private const int ErrorLength = 200;

    private static readonly ProgramQuestion Question = new()
    {
        Program = "Codex",
        Arguments = ["app-server"],
        // The plan's sign-in is asked for, not an API key.
        LeftOut = ["OPENAI_API_KEY", "CODEX_API_KEY"],
        FirstLine = $$$$"""{"id":{{{{InitializeId}}}},"method":"initialize","params":{"clientInfo":{"name":"deskdash","title":"DeskDash","version":"1"}}}""",
        Read = ReadLine,
    };

    /// <summary>Without params: Codex up to 0.130 refuses any here.</summary>
    private static readonly string LimitsRequest = $$$"""
        {"method":"initialized"}
        {"id":{{{LimitsId}}},"method":"account/rateLimits/read"}
        """.ReplaceLineEndings("\n");

    public PlanLimits Read() => Question.Ask(InstalledProgram.Find(
        "codex", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "OpenAI", "Codex", "bin")));

    /// <summary>One line of the app-server: what to send next, the limits, or null when it is something else.</summary>
    public static ProgramReply? ReadLine(string line)
    {
        try
        {
            using var document = JsonDocument.Parse(line);
            var message = document.RootElement;
            // With a method it is a notice or a question of Codex itself.
            if (Text(message, "method") is not null || Number(message, "id") is not { } id || id is not (InitializeId or LimitsId))
            {
                return null;
            }

            if (Object(message, "error") is { } error)
            {
                var words = Text(error, "message") ?? "no reason given";
                return SignedOut(words)
                    ? new ProgramReply(PlanLimits.Without(PlanProblem.NoPlan))
                    : throw new PlanLimitsException($"Codex did not say the limits ({(words.Length > ErrorLength ? words[..ErrorLength] + "…" : words)}). An older version may not know the question.");
            }

            if (id == InitializeId)
            {
                return new ProgramReply(null, LimitsRequest);
            }

            return Object(message, "result") is { } result && Object(result, "rateLimits") is { } limits
                ? new ProgramReply(Limits(Window(limits, "primary"), Window(limits, "secondary")))
                : throw new PlanLimitsException("Codex answered without the limits.");
        }
        catch (JsonException)
        {
            return null; // not a message: a notice of the program or of npm
        }
    }

    /// <summary>Not signed in, signed in with an API key, or with a sign-in OpenAI no longer takes.</summary>
    private static bool SignedOut(string error) =>
        error.Contains("authentication required", StringComparison.OrdinalIgnoreCase) || error.Contains("401 Unauthorized", StringComparison.OrdinalIgnoreCase);

    /// <summary>The shorter first; the only one first too.</summary>
    private static PlanLimits Limits(LimitWindow? primary, LimitWindow? secondary) => (primary, secondary) switch
    {
        (null, _) => new(secondary),
        (_, null) => new(primary),
        _ => primary.Minutes > secondary.Minutes ? new(secondary, primary) : new(primary, secondary),
    };

    private static LimitWindow? Window(JsonElement limits, string name) => Object(limits, name) is not { } window
        ? null
        : new LimitWindow(
            Number(window, "windowDurationMins") is { } minutes and > 0 and < int.MaxValue ? (int)minutes : null,
            Number(window, "usedPercent") is { } used ? Math.Clamp(used, 0, 100) : null,
            Number(window, "resetsAt") is { } at and > 0 and < 253402300800 ? DateTimeOffset.FromUnixTimeSeconds((long)at) : null);
}
