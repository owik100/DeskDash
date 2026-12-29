using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The open sessions of Claude Code from Claude Code itself: "claude agents --json", its list for scripts. No model is
/// called and no conversation is read.
/// <para>
/// Starting it every second would be a waste. Claude Code keeps a small file for each open session and writes it when the
/// session's state changes, so the program is asked only after one of those files changed, and every
/// <see cref="AskEvery"/> in case a session ended without a word. The files' own format is not documented: only their
/// dates are relied on, and the time of the last change is taken from them when it is there.
/// </para>
/// </summary>
public sealed class ClaudeCodeSessions : IAgentSessionsSource
{
    public static readonly TimeSpan AskEvery = TimeSpan.FromSeconds(30);

    /// <summary>The wait after a failure, and while Claude Code is not there or too old.</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);

    private const int NameLength = 80;

    private readonly TimeProvider _time;
    private readonly string _folder;
    private readonly Func<(string Output, string Errors)?> _ask;

    // Read on the provider's own loop only.
    private Dictionary<string, (AgentState State, DateTimeOffset? Since)> _known = [];
    private AgentSessions? _last;
    private AgentSessionsException? _failure;
    private string? _files;
    private DateTimeOffset _askedAt;

    public ClaudeCodeSessions(TimeProvider time)
        : this(time, SessionsFolder(), AskClaude)
    {
    }

    /// <param name="folder">Where Claude Code keeps the files of its open sessions; it may not exist.</param>
    /// <param name="ask">Everything "claude agents --json" wrote; null when Claude Code is not installed.</param>
    public ClaudeCodeSessions(TimeProvider time, string folder, Func<(string Output, string Errors)?> ask)
    {
        _time = time;
        _folder = folder;
        _ask = ask;
    }

    public string App => "claude";

    public AgentSessions Read()
    {
        var now = _time.GetUtcNow();
        // Looked at before the question: a change meanwhile is then asked about the next time.
        var files = Files();
        var waited = (now - _askedAt).Duration();
        var settled = _failure is null && _last is { Problem: null };
        if (waited < (settled ? AskEvery : RetryAfter) && (!settled || files == _files))
        {
            return _failure is null ? _last! : throw _failure;
        }

        _files = files;
        _askedAt = now;
        try
        {
            _last = _ask() is { } said ? Sessions(said.Output, said.Errors, now) : AgentSessions.Without(AgentProblem.NotInstalled);
            _failure = null;
            return _last;
        }
        catch (Exception ex) when (ex is IOException or TimeoutException or AgentSessionsException)
        {
            _failure = ex as AgentSessionsException
                ?? new AgentSessionsException(ex is TimeoutException ? "Claude Code did not answer in time." : ex.Message, ex);
            throw _failure;
        }
    }

    private AgentSessions Sessions(string output, string errors, DateTimeOffset now)
    {
        // A notice may come before the list.
        var start = output.IndexOf('[', StringComparison.Ordinal);
        try
        {
            using var document = JsonDocument.Parse(start < 0 ? "null" : output[start..]);
            if (document.RootElement.ValueKind == JsonValueKind.Array)
            {
                var sessions = new List<AgentSession>();
                foreach (var entry in document.RootElement.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object))
                {
                    if (Session(entry, now) is { } session && sessions.TrueForAll(s => s.Id != session.Id))
                    {
                        sessions.Add(session);
                    }
                }

                _known = sessions.ToDictionary(s => s.Id, s => (s.State, s.Since));
                return new AgentSessions(sessions);
            }
        }
        catch (JsonException)
        {
            // Said below.
        }

        // Older ones know the command without --json, or not at all.
        return errors.Contains("unknown option", StringComparison.OrdinalIgnoreCase) || errors.Contains("unknown command", StringComparison.OrdinalIgnoreCase)
            ? AgentSessions.Without(AgentProblem.Outdated)
            : throw new AgentSessionsException("Claude Code did not list its sessions.");
    }

    private AgentSession? Session(JsonElement entry, DateTimeOffset now)
    {
        var pid = Number(entry, "pid");
        if ((Text(entry, "sessionId") ?? pid?.ToString(System.Globalization.CultureInfo.InvariantCulture)) is not { } own)
        {
            return null;
        }

        var id = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"claude {own}")))[..12];
        var status = Text(entry, "status");
        var state = StateOf(status, Text(entry, "state"));
        // Only a change seen from here has a time of its own; what was so at the first look may be so for long.
        DateTimeOffset? since = SinceInFile(pid, status)
            ?? (_known.TryGetValue(id, out var before) ? before.State == state ? before.Since : now : null);
        return new AgentSession(id, Short(Text(entry, "name")), Folder(Text(entry, "cwd")), state, state == AgentState.Waiting ? NeedOf(Text(entry, "waitingFor")) : null, since);
    }

    /// <param name="status">busy, waiting or idle; not always there.</param>
    /// <param name="state">Of sessions in the background: working, blocked (stays when the status is gone), done and others.</param>
    private static AgentState StateOf(string? status, string? state) => (status, state) switch
    {
        ("busy", _) => AgentState.Working,
        ("waiting", _) or (_, "blocked") => AgentState.Waiting,
        (null, "working") => AgentState.Working,
        _ => AgentState.Idle,
    };

    private static AgentNeed? NeedOf(string? waitingFor) => waitingFor switch
    {
        null => null,
        _ when waitingFor.Contains("permission", StringComparison.OrdinalIgnoreCase) || waitingFor.Contains("sandbox", StringComparison.OrdinalIgnoreCase) => AgentNeed.Permission,
        _ when waitingFor.Contains("input", StringComparison.OrdinalIgnoreCase) => AgentNeed.Answer,
        _ => null,
    };

    /// <summary>"C:\Projects\DeskDash" is "DeskDash": the rest is nobody's business.</summary>
    private static string? Folder(string? path) => Short(path?.TrimEnd('\\', '/').Split('\\', '/')[^1]);

    private static string? Short(string? words)
    {
        var line = string.Join(' ', (words ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return line.Length == 0 ? null : line.Length <= NameLength ? line : string.Concat(line.AsSpan(0, NameLength - 1).TrimEnd(), "…");
    }

    /// <summary>When the session came to this status, as its file says; null when the file says nothing of it.</summary>
    private DateTimeOffset? SinceInFile(double? pid, string? status)
    {
        if (pid is not > 0 || status is null)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(_folder, $"{(long)pid}.json")));
            return document.RootElement.ValueKind == JsonValueKind.Object && Text(document.RootElement, "status") == status
                && Number(document.RootElement, "statusUpdatedAt") is { } at and > 0 and < 253402300800000
                    ? DateTimeOffset.FromUnixTimeMilliseconds((long)at)
                    : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    /// <summary>The names and dates of the files, which change with the sessions; the keys next to them are not looked at.</summary>
    private string Files()
    {
        try
        {
            return string.Join('|', new DirectoryInfo(_folder).EnumerateFiles("*.json")
                .Select(f => $"{f.Name} {f.LastWriteTimeUtc.Ticks}").Order(StringComparer.Ordinal));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "";
        }
    }

    private static string SessionsFolder() => Path.Combine(
        Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR") is { Length: > 0 } own
            ? own
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude"),
        "sessions");

    private static (string Output, string Errors)? AskClaude() => InstalledProgram.Find("claude") is { } path
        ? ProgramProcess.ReadAll(
            path,
            ["agents", "--json"],
            ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"],
            // Updating itself is for when the user runs it.
            [("DISABLE_AUTOUPDATER", "1")],
            TimeSpan.FromSeconds(15))
        : null;
}
