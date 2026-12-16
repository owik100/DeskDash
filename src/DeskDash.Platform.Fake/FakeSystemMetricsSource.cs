using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up metrics that move over time (CPU and GPU follow slow waves), with two GPUs (the second without a temperature sensor).
/// Set <see cref="Fixed"/> to return exact values in tests.
/// </summary>
public sealed class FakeSystemMetricsSource : ISystemMetricsSource
{
    private const long RamTotal = 32L * 1024 * 1024 * 1024;

    private readonly TimeProvider _time;
    private readonly DateTimeOffset _start;

    public FakeSystemMetricsSource(TimeProvider time)
    {
        _time = time;
        _start = time.GetUtcNow();
    }

    /// <summary>When set, <see cref="Read"/> returns it instead of generated values.</summary>
    public SystemMetrics? Fixed { get; set; }

    /// <summary>When set, <see cref="Read"/> throws it, as a broken sensor would.</summary>
    public Exception? Failure { get; set; }

    public SystemMetrics Read()
    {
        if (Failure is { } failure)
        {
            throw failure;
        }

        if (Fixed is { } fixedMetrics)
        {
            return fixedMetrics;
        }

        var t = (_time.GetUtcNow() - _start).TotalSeconds;
        var cpu = Wave(t, period: 20, min: 5, max: 85);
        var ramUsage = Wave(t, period: 60, min: 40, max: 60);
        var gpuUsage = Wave(t, period: 30, min: 0, max: 99);

        return new SystemMetrics(
            CpuUsage: cpu,
            CpuTemperature: 40 + cpu * 0.4,
            RamUsage: Math.Round(ramUsage),
            RamUsedBytes: (long)(RamTotal * ramUsage / 100),
            RamTotalBytes: RamTotal,
            CpuPower: 8 + cpu * 0.9,
            CpuFan: 650 + cpu * 9,
            Gpus:
            [
                new GpuMetrics(0, "Fake GPU", Usage: gpuUsage, Temperature: 35 + Wave(t, period: 30, min: 0, max: 40),
                    MemoryUsedBytes: (long)((1.5 + Wave(t, period: 30, min: 0, max: 5)) * 1024 * 1024 * 1024), MemoryTotalBytes: 8L * 1024 * 1024 * 1024, HasMemory: true,
                    PowerWatts: 15 + gpuUsage * 1.6, HasPower: true,
                    // The fans stop while the card is cool, as on most cards today.
                    FanRpm: gpuUsage < 40 ? 0 : 900 + (gpuUsage - 40) * 20, HasFanRpm: true,
                    FanPercent: gpuUsage < 40 ? 0 : 30 + (gpuUsage - 40) * 0.8, HasFanPercent: true),
                new GpuMetrics(1, "Fake Integrated GPU", Usage: 2, Temperature: null, HasTemperature: false),
            ]);
    }

    private static double Wave(double seconds, double period, double min, double max) =>
        min + (max - min) * (0.5 + 0.5 * Math.Sin(2 * Math.PI * seconds / period));
}
