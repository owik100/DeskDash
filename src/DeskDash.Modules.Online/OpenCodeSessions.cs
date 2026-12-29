using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>
/// The sessions of OpenCode from its own server (<see cref="OpenCodeServer"/>). It knows every session there ever was and
/// not which are open in a window: listed are those at work, and while OpenCode is open those at rest used not long ago.
/// </summary>
/// <param name="installed">Asked only when its server does not run.</param>
/// <param name="hasWindow">Whether OpenCode is open in any window.</param>
public sealed class OpenCodeSessions(TimeProvider time, Func<bool> installed, Func<IReadOnlyList<OpenCodeSession>?> sessions, Func<bool> hasWindow) : IAgentSessionsSource
{
    /// <summary>One at rest for longer is history, not an open session.</summary>
    public static readonly TimeSpan RestsFor = TimeSpan.FromHours(1);

    // Read on the provider's own loop only.
    private Dictionary<string, (AgentState State, DateTimeOffset? Since)> _known = [];

    public OpenCodeSessions(TimeProvider time, OpenCodeServer server)
        : this(time, () => Directory.Exists(server.Folder), server.Sessions, server.HasWindow)
    {
    }

    public string App => "opencode";

    public AgentSessions Read()
    {
        var now = time.GetUtcNow();
        var all = sessions();
        if (all is null && !installed())
        {
            return AgentSessions.Without(AgentProblem.NotInstalled);
        }

        List<OpenCodeSession> open = [.. (all ?? []).Where(s => s.Working || (Time(s.Info, "idle") is { } idle && now - idle < RestsFor))];
        if (open.Exists(s => !s.Working) && !hasWindow())
        {
            open.RemoveAll(s => !s.Working);
        }

        List<AgentSession> listed = [.. open.Select(s => Session(s, now))];
        _known = listed.ToDictionary(s => s.Id, s => (s.State, s.Since));
        return new AgentSessions(listed);
    }

    private AgentSession Session(OpenCodeSession session, DateTimeOffset now)
    {
        var id = AgentSession.IdOf(App, Text(session.Info, "id")!);
        AgentNeed? need = session.Forms.Count > 0 ? AgentNeed.Answer : session.Permissions.Count > 0 ? AgentNeed.Permission : null;
        var state = need is not null ? AgentState.Waiting : session.Working ? AgentState.Working : AgentState.Idle;
        var since = _known.TryGetValue(id, out var before) && before.State == state ? before.Since : state switch
        {
            AgentState.Idle => Time(session.Info, "idle"),
            // OpenCode's own time is that of the whole turn, with the waiting in it.
            AgentState.Working when before.State != AgentState.Waiting => Time(session.Info, "busy"),
            _ => _known.ContainsKey(id) ? now : null,
        };
        return new AgentSession(id, ClaudeCodeSessions.Short(Text(session.Info, "title")), FolderOf(session.Info), state, need, since);
    }

    internal static string? FolderOf(JsonElement info) => Object(info, "location") is { } location ? ClaudeCodeSessions.Folder(Text(location, "directory")) : null;

    private static DateTimeOffset? Time(JsonElement info, string name) =>
        Object(info, "time") is { } times && Number(times, name) is { } at and > 0 and < 253402300800000 ? DateTimeOffset.FromUnixTimeMilliseconds((long)at) : null;
}
