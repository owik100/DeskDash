using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The open sessions of Codex from Codex itself: the server it keeps in the background for its windows says which are
/// open and what each is doing (<see cref="CodexServer"/>). No model is called, and of a conversation only whether it
/// ends with a question. A Codex too old to keep such a server looks like one with no session open.
/// </summary>
public sealed class CodexSessions : IAgentSessionsSource
{
    /// <summary>The wait after a failure: each may take seconds, which the sessions of other programs wait too.</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);

    private readonly TimeProvider _time;
    private readonly Func<bool> _installed;
    private readonly Func<IReadOnlyList<CodexThread>?> _threads;
    private readonly Func<bool> _hasWindow;

    // Read on the provider's own loop only.
    private Dictionary<string, (AgentState State, DateTimeOffset? Since)> _known = [];
    private AgentSessionsException? _failure;
    private DateTimeOffset _failedAt;

    public CodexSessions(TimeProvider time, CodexServer server)
        : this(time, () => Directory.Exists(server.Folder), () => server.Threads(), CodexServer.HasWindow)
    {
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

            List<AgentSession> sessions = [.. CodexServer.WithWindow(threads ?? [], _hasWindow).Where(t => t.IsSession).Select(t => Session(t, now)).DistinctBy(s => s.Id)];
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

    private AgentSession Session(CodexThread open, DateTimeOffset now)
    {
        var thread = open.Thread;
        var id = AgentSession.IdOf(App, Text(thread, "id")!);
        var rests = open.State != "active";
        // A question it goes on without holds nobody up while it works.
        AgentNeed? need = rests ? open.Unanswered.Count > 0 ? AgentNeed.Answer : null
            : open.Waits("waitingOnApproval") ? AgentNeed.Permission : open.Waits("waitingOnUserInput") ? AgentNeed.Answer : null;
        var state = need is not null ? AgentState.Waiting : rests ? AgentState.Idle : AgentState.Working;
        // At the first look only one with its turn over has a time: that of its last change.
        var since = _known.TryGetValue(id, out var before) ? before.State == state ? before.Since : now
            : rests && Number(thread, "updatedAt") is { } at and > 0 and < 253402300800 ? DateTimeOffset.FromUnixTimeSeconds((long)at) : (DateTimeOffset?)null;
        return new AgentSession(id, ClaudeCodeSessions.Short(Text(thread, "name")), ClaudeCodeSessions.Folder(Text(thread, "cwd")), state, need, since);
    }
}
