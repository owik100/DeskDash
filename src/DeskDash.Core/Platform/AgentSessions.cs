using System.Security.Cryptography;
using System.Text;

namespace DeskDash.Core.Platform;

/// <summary>What the open sessions of an AI coding program (Claude Code, Codex, OpenCode) on this computer are doing.</summary>
public interface IAgentSessionsSource
{
    /// <summary>The program: "claude", "codex" or "opencode".</summary>
    string App { get; }

    /// <summary>
    /// The sessions now. Called every second while someone watches, so it is to ask the program only when something may
    /// have changed. Throws <see cref="AgentSessionsException"/> while there is no answer; what the user has to set up
    /// is no exception but the answer's <see cref="AgentSessions.Problem"/>.
    /// </summary>
    AgentSessions Read();
}

/// <summary>No usable answer; the message says why, for the log.</summary>
public sealed class AgentSessionsException(string message, Exception? inner = null) : Exception(message, inner);

public enum AgentState
{
    /// <summary>It has nothing to do: finished, or not asked anything yet.</summary>
    Idle,

    Working,

    /// <summary>It stands until the user answers.</summary>
    Waiting,
}

/// <summary>What a waiting session needs.</summary>
public enum AgentNeed
{
    /// <summary>To be allowed something: to run a command, to change a file.</summary>
    Permission,

    /// <summary>An answer to a question.</summary>
    Answer,
}

/// <summary>Why a program tells no sessions.</summary>
public enum AgentProblem
{
    /// <summary>It is not on this computer.</summary>
    NotInstalled,

    /// <summary>It is too old to know the question.</summary>
    Outdated,

    /// <summary>It gave no answer, and there is no earlier one to show; the reason is in the log.</summary>
    NoAnswer,
}

/// <param name="Id">The same as long as the session is open; says nothing of it.</param>
/// <param name="Name">What the session is about, as its program calls it; null when it has no name.</param>
/// <param name="Folder">The last part of the folder it works in, never the whole path.</param>
/// <param name="Need">Of a waiting one, when known.</param>
/// <param name="Since">When it came to this state; null when not known.</param>
public sealed record AgentSession(string Id, string? Name, string? Folder, AgentState State, AgentNeed? Need, DateTimeOffset? Since)
{
    /// <summary>The <see cref="Id"/> of the session its program knows as <paramref name="own"/>.</summary>
    public static string IdOf(string app, string own) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"{app} {own}")))[..12];
}

public sealed record AgentSessions(IReadOnlyList<AgentSession> Sessions, AgentProblem? Problem = null)
{
    public static AgentSessions Without(AgentProblem problem) => new([], problem);
}
