using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up limits of a plan worked out from the time: they grow until they start again, the 5-hour one up to 90%, past its
/// warning colors. No program is started. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
/// <param name="ahead">How far this one's time is ahead, so that two services do not show the same.</param>
/// <param name="monthly">Whether the plan has a third limit, of 30 days.</param>
public abstract class FakePlanLimitsSource(TimeProvider time, TimeSpan ahead, bool monthly = false) : IPlanLimitsSource
{
    private int _requests;

    /// <summary>When set, <see cref="Read"/> returns what it returns, and throws what it throws.</summary>
    public Func<PlanLimits>? Fixed { get; set; }

    /// <summary>How many times <see cref="Read"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public PlanLimits Read()
    {
        Interlocked.Increment(ref _requests);
        return Fixed is { } answer ? answer() : new PlanLimits(
            Window(LimitWindow.FiveHours, 5, 90), Window(LimitWindow.SevenDays, 10, 70), monthly ? Window(LimitWindow.ThirtyDays, 5, 60) : null);
    }

    private LimitWindow Window(int minutes, double from, double to)
    {
        var now = time.GetUtcNow().ToUnixTimeSeconds();
        var seconds = minutes * 60L;
        var passed = (now + (long)ahead.TotalSeconds) % seconds;
        return new LimitWindow(minutes, Math.Round(from + (to - from) * passed / seconds), DateTimeOffset.FromUnixTimeSeconds(now - passed + seconds));
    }
}

public sealed class FakeClaudeLimitsSource(TimeProvider time) : FakePlanLimitsSource(time, TimeSpan.Zero), IClaudeLimitsSource;

public sealed class FakeCodexLimitsSource(TimeProvider time) : FakePlanLimitsSource(time, TimeSpan.FromHours(50)), ICodexLimitsSource;

public sealed class FakeOpenCodeLimitsSource(TimeProvider time) : FakePlanLimitsSource(time, TimeSpan.FromHours(101), monthly: true), IOpenCodeLimitsSource;
