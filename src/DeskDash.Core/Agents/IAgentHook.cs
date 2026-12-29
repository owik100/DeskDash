namespace DeskDash.Core.Agents;

public enum AgentHookState
{
    Off,

    On,

    /// <summary>It is there, but not as this DeskDash needs it (another port, or from an older one): turning it on again puts it right.</summary>
    Outdated,

    /// <summary>It is there, but the program's own setting turns all hooks off.</summary>
    Blocked,

    /// <summary>The program was never used on this computer.</summary>
    NotInstalled,
}

/// <summary>
/// The entry in Claude Code's own settings that makes it bring its questions to DeskDash as well. Written and removed only
/// when the user asks for it in the panel; everything else in that file stays as it is.
/// </summary>
public interface IAgentHook
{
    /// <summary>The file with the entry.</summary>
    string Path { get; }

    /// <param name="port">The port of this server on this computer.</param>
    /// <exception cref="IOException">The file can't be read, or is no JSON.</exception>
    AgentHookState State(int port);

    /// <exception cref="IOException">The file can't be read or written, or is no JSON; it stays as it was.</exception>
    void TurnOn(int port);

    /// <inheritdoc cref="TurnOn"/>
    void TurnOff();
}
