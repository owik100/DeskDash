using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up Claude limits worked out from the time: both grow until they start again, the 5-hour one up to 90%, past its
/// warning colors. Claude Code is not started. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
public sealed class FakeClaudeLimitsSource(TimeProvider time) : IClaudeLimitsSource
{
    private int _requests;

    /// <summary>When set, <see cref="Read"/> returns what it returns, and throws what it throws.</summary>
    public Func<ClaudeLimits>? Fixed { get; set; }

    /// <summary>How many times <see cref="Read"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public ClaudeLimits Read()
    {
        Interlocked.Increment(ref _requests);
        return Fixed is { } answer ? answer() : new ClaudeLimits(Window(TimeSpan.FromHours(5), 5, 90), Window(TimeSpan.FromDays(7), 10, 70));
    }

    private ClaudeWindow Window(TimeSpan length, double from, double to)
    {
        var now = time.GetUtcNow().ToUnixTimeSeconds();
        var seconds = (long)length.TotalSeconds;
        var passed = now % seconds;
        return new ClaudeWindow(Math.Round(from + (to - from) * passed / seconds), DateTimeOffset.FromUnixTimeSeconds(now - passed + seconds));
    }
}
