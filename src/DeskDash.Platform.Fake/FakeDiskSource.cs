using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Two made-up drives: "C:" Windows (1 TB, 75% full) and "D:" Games (2 TB), busy in slow waves worked out from the time.
/// Set <see cref="FixedDrives"/> or <see cref="FixedActivity"/> to return exact readings in tests.
/// </summary>
public sealed class FakeDiskSource : IDiskSource
{
    private const long Gb = 1024L * 1024 * 1024;

    private readonly TimeProvider _time;
    private readonly DateTimeOffset _start;

    public FakeDiskSource(TimeProvider time)
    {
        _time = time;
        _start = time.GetUtcNow();
    }

    /// <summary>When set, <see cref="Drives"/> returns it.</summary>
    public IReadOnlyList<DiskSpaceReading>? FixedDrives { get; set; }

    /// <summary>When set, <see cref="Activity"/> returns it for every drive.</summary>
    public DiskActivityReading? FixedActivity { get; set; }

    public IReadOnlyList<DiskSpaceReading> Drives() =>
        FixedDrives ??
        [
            new DiskSpaceReading("C", "Windows", 1000 * Gb, 250 * Gb),
            new DiskSpaceReading("D", "Games", 2000 * Gb, 1100 * Gb),
        ];

    public DiskActivityReading? Activity(string letter)
    {
        if (FixedActivity is { } fixedActivity)
        {
            return fixedActivity;
        }

        var t = (_time.GetUtcNow() - _start).TotalSeconds + (letter == "D" ? 17 : 0);
        var busy = Math.Max(0, Math.Sin(2 * Math.PI * t / 40));
        return new DiskActivityReading(
            Math.Round(busy * 180 * 1024 * 1024),
            Math.Round((0.5 + 0.5 * Math.Sin(2 * Math.PI * t / 23)) * 12 * 1024 * 1024),
            Math.Round(3 + busy * 70));
    }
}
