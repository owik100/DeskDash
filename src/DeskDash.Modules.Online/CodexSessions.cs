using System.ComponentModel;
using System.Diagnostics;
using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The open sessions of Codex from Codex itself: the server it keeps in the background for its windows says which are
/// open and what each is doing (<see cref="CodexServer"/>). No model is called, and of a conversation only whether it
/// ends with a question. A Codex too old to keep such a server looks like one with no session open.
/// </summary>
public sealed class CodexSessions : IAgentSessionsSource, IDisposable
{
    /// <summary>The wait after a failure: each may take seconds, which the sessions of other programs wait too.</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);

    private readonly TimeProvider _time;
    private readonly Func<bool> _installed;
    private readonly Func<IReadOnlyList<CodexThread>?> _threads;
    private readonly Func<bool> _hasWindow;
    private readonly CodexServer? _server;

    // Read on the provider's own loop only.
    private Dictionary<string, (AgentState State, DateTimeOffset? Since)> _known = [];
    private AgentSessionsException? _failure;
    private DateTimeOffset _failedAt;

    public CodexSessions(TimeProvider time)
        : this(time, CodexServer.CodexFolder())
    {
    }

    /// <param name="folder">Codex's own folder; it may not exist.</param>
    public CodexSessions(TimeProvider time, string folder)
    {
        _time = time;
        _server = new CodexServer(folder);
        _threads = _server.Threads;
        _installed = () => Directory.Exists(folder);
        _hasWindow = HasWindow;
    }

    /// <param name="installed">Asked only when Codex's server does not run.</param>
    /// <param name="threads">The open threads as Codex describes them; null when its server does not run.</param>
    /// <param name="hasWindow">Whether Codex is open in any terminal.</param>
    public CodexSessions(TimeProvider time, Func<bool> installed, Func<IReadOnlyList<CodexThread>?> threads, Func<bool> hasWindow)
    {
        _hasWindow = hasWindow;
        _time = time;
        _installed = installed;
        _threads = threads;
    }

    public string App => "codex";

    public AgentSessions Read()
    {
        var now = _time.GetUtcNow();
        if (_failure is not null && (now - _failedAt).Duration() < RetryAfter)
        {
            throw _failure;
        }

        try
        {
            var threads = _threads();
            _failure = null;
            if (threads is null && !_installed())
            {
                return AgentSessions.Without(AgentProblem.NotInstalled);
            }

            // Codex keeps a session for a minute after its terminal was closed. Which one was closed it does not say, but
            // with no terminal left it was every one of them; what still works goes on without.
            if (threads is not null && threads.Any(LeftBehind) && !_hasWindow())
            {
                threads = [.. threads.Where(t => !LeftBehind(t))];
            }

            List<AgentSession> sessions = [.. (threads ?? []).Select(t => Session(t, now)).OfType<AgentSession>().DistinctBy(s => s.Id)];
            _known = sessions.ToDictionary(s => s.Id, s => (s.State, s.Since));
            return new AgentSessions(sessions);
        }
        catch (AgentSessionsException ex)
        {
            _failure = ex;
            _failedAt = now;
            throw;
        }
    }

    public void Dispose() => _server?.Dispose();

    /// <summary>Null for what is no session of the user: a helper of another session, or a passing one of Codex itself.</summary>
    private AgentSession? Session(CodexThread open, DateTimeOffset now)
    {
        var thread = open.Thread;
        if (Text(thread, "id") is not { } own || Text(thread, "parentThreadId") is not null || True(thread, "ephemeral")
            || Object(thread, "status") is not { } status || Text(status, "type") is not { } type || type == "notLoaded")
        {
            return null;
        }

        var id = AgentSession.IdOf(App, own);
        AgentNeed? need = type != "active" ? open.Asks ? AgentNeed.Answer : null : Flag(status, "waitingOnApproval") ? AgentNeed.Permission : Flag(status, "waitingOnUserInput") ? AgentNeed.Answer : null;
        var state = need is not null ? AgentState.Waiting : type == "active" ? AgentState.Working : AgentState.Idle;
        // At the first look only one with its turn over has a time: that of its last change.
        var since = _known.TryGetValue(id, out var before) ? before.State == state ? before.Since : now
            : type != "active" && Number(thread, "updatedAt") is { } at and > 0 and < 253402300800 ? DateTimeOffset.FromUnixTimeSeconds((long)at) : (DateTimeOffset?)null;
        return new AgentSession(id, ClaudeCodeSessions.Short(Text(thread, "name")), ClaudeCodeSessions.Folder(Text(thread, "cwd")), state, need, since);
    }

    /// <summary>One from a terminal, at rest: nothing says whether that terminal is still open.</summary>
    private static bool LeftBehind(CodexThread open) =>
        Text(open.Thread, "originator") == "codex-tui" && Object(open.Thread, "status") is { } status && Text(status, "type") != "active";

    /// <summary>Whether a codex runs besides its server and what keeps that up to date, both from a folder of their own.</summary>
    private static bool HasWindow()
    {
        var running = Process.GetProcessesByName("codex");
        try
        {
            return running.Any(p =>
            {
                try
                {
                    return p.MainModule?.FileName.Contains("app-server-daemon", StringComparison.OrdinalIgnoreCase) != true;
                }
                catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or NotSupportedException)
                {
                    // Of another user, or just ended: rather one session too many than one too few.
                    return true;
                }
            });
        }
        finally
        {
            foreach (var process in running)
            {
                process.Dispose();
            }
        }
    }

    private static bool True(JsonElement parent, string name) => parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private static bool Flag(JsonElement status, string name) => status.TryGetProperty("activeFlags", out var flags) && flags.ValueKind == JsonValueKind.Array
        && flags.EnumerateArray().Any(f => f.ValueKind == JsonValueKind.String && f.GetString() == name);
}
