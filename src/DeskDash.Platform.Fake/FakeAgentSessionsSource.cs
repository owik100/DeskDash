using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up sessions that go through their states by the clock: one works, waits for the user and rests in turns, the others
/// keep to one. No program is started. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
public sealed class FakeAgentSessionsSource(TimeProvider time) : IAgentSessionsSource
{
    private const int Round = 60;

    private readonly DateTimeOffset _start = time.GetUtcNow();
    private int _requests;

    /// <summary>When set, <see cref="Read"/> returns what it returns, and throws what it throws.</summary>
    public Func<AgentSessions>? Fixed { get; set; }

    /// <summary>How many times <see cref="Read"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public string App => "claude";

    public AgentSessions Read()
    {
        Interlocked.Increment(ref _requests);
        if (Fixed is { } answer)
        {
            return answer();
        }

        var now = time.GetUtcNow();
        var passed = now.ToUnixTimeSeconds() % Round;
        var (state, from) = passed < 30 ? (AgentState.Working, 0) : passed < 45 ? (AgentState.Waiting, 30) : (AgentState.Idle, 45);
        return new AgentSessions(
        [
            new("demo1", "Add a login page", "webshop", state, state == AgentState.Waiting ? AgentNeed.Permission : null, DateTimeOffset.FromUnixTimeSeconds(now.ToUnixTimeSeconds() - passed + from)),
            new("demo2", "Fix the failing tests", "api", AgentState.Working, null, _start.AddMinutes(-4)),
            new("demo3", "Write the release notes", "webshop", AgentState.Idle, null, _start.AddMinutes(-25)),
        ]);
    }
}
