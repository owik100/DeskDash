using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// A made-up ping: about 20 ms that wanders by a few, a spike to about 120 ms for 3 seconds of every minute, and no
/// answer once a minute, worked out from the time, so it moves like a real one without sending anything. Set
/// <see cref="Fixed"/> to return an exact answer in tests.
/// </summary>
public sealed class FakePingSource : IPingSource
{
    private readonly TimeProvider _time;
    private readonly DateTimeOffset _start;

    public FakePingSource(TimeProvider time)
    {
        _time = time;
        _start = time.GetUtcNow();
    }

    /// <summary>When set, <see cref="Send"/> returns it instead of a generated answer.</summary>
    public Func<string, double?>? Fixed { get; set; }

    public double? Send(string host, TimeSpan timeout)
    {
        if (Fixed is { } answer)
        {
            return answer(host);
        }

        var seconds = (_time.GetUtcNow() - _start).TotalSeconds;
        var second = (int)(seconds % 60);
        if (second == 47)
        {
            return null;
        }

        return second is >= 30 and < 33 ? 118 + 4 * Math.Sin(seconds) : Math.Round(20 + 3 * Math.Sin(seconds / 7) + 1.5 * Math.Sin(seconds * 1.3));
    }
}
