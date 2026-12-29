using DeskDash.Core.Agents;

namespace DeskDash.Platform.Fake;

/// <summary>The hook in memory only: the settings of the real Claude Code are never touched.</summary>
public sealed class FakeAgentHook : IAgentHook
{
    public string Path => "settings.json";

    public AgentHookState Now { get; set; } = AgentHookState.Off;

    public AgentHookState State(int port) => Now;

    public void TurnOn(int port) => Now = AgentHookState.On;

    public void TurnOff() => Now = AgentHookState.Off;
}
