using DeskDash.Core.Platform;

namespace DeskDash.Core.Agents;

/// <summary>
/// An AI program whose questions are looked for, unlike one that brings them itself (<see cref="AgentAsks.AskAsync"/>).
/// Both members may be called from several threads.
/// </summary>
public interface IAgentAskSource
{
    /// <summary>The questions that wait now, only those a device can answer. None while the program gives no answer.</summary>
    IReadOnlyList<AgentAsk> Look();

    /// <param name="answers">Checked already: they fit the questions of <paramref name="ask"/>.</param>
    /// <returns>Never <see cref="AgentAnswerResult.Wrong"/>.</returns>
    /// <exception cref="AgentSessionsException">The program did not take it.</exception>
    AgentAnswerResult Answer(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>> answers);
}
