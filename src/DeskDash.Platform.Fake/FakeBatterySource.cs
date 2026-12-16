using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// A laptop battery on battery power, from 80% down by one percent every two minutes to 20%, with the time left to
/// match. Set <see cref="Fixed"/> (or <see cref="None"/>) for exact readings in tests.
/// </summary>
public sealed class FakeBatterySource(TimeProvider time) : IBatterySource
{
    private readonly DateTimeOffset _start = time.GetUtcNow();

    public BatteryReading? Fixed { get; set; }

    /// <summary>A computer without a battery.</summary>
    public bool None { get; set; }

    public BatteryReading? Read()
    {
        if (None)
        {
            return null;
        }

        if (Fixed is not null)
        {
            return Fixed;
        }

        var level = Math.Max(20, 80 - Math.Floor((time.GetUtcNow() - _start).TotalMinutes / 2));
        return new BatteryReading(level, false, TimeSpan.FromMinutes(level * 3));
    }
}
