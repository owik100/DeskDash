using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// A made-up "Ethernet" card: a calm background (about 2 Mb/s down, 0.3 Mb/s up) with a download burst of about 80 Mb/s
/// for 10 seconds of every minute, worked out from the time, so it moves like a real one. A "Wi-Fi" card is there but
/// not connected. Set <see cref="Fixed"/> to return exact readings in tests.
/// </summary>
public sealed class FakeNetworkSource : INetworkSource
{
    public const string EthernetId = "0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a01";
    public const string WifiId = "0f6a3c2e-6b3e-4d55-9c43-2f1b8f0d9a02";

    private const double DownBytesPerSecond = 2_000_000 / 8.0;
    private const double UpBytesPerSecond = 300_000 / 8.0;
    private const double BurstBytesPerSecond = 80_000_000 / 8.0;

    private readonly TimeProvider _time;
    private readonly DateTimeOffset _start;

    public FakeNetworkSource(TimeProvider time)
    {
        _time = time;
        _start = time.GetUtcNow();
    }

    /// <summary>When set, <see cref="Read"/> returns it instead of generated readings.</summary>
    public IReadOnlyList<NetworkAdapterReading>? Fixed { get; set; }

    public IReadOnlyList<NetworkAdapterReading> Read()
    {
        if (Fixed is { } fixedReadings)
        {
            return fixedReadings;
        }

        var t = (_time.GetUtcNow() - _start).TotalSeconds;
        // The burst runs from second 30 to 40 of each minute; the bytes it has moved so far.
        var minutes = Math.Floor(t / 60);
        var burstSeconds = minutes * 10 + Math.Clamp(t - minutes * 60 - 30, 0, 10);
        var received = (ulong)(DownBytesPerSecond * t + BurstBytesPerSecond * burstSeconds);
        var sent = (ulong)(UpBytesPerSecond * t);

        return
        [
            new NetworkAdapterReading(EthernetId, "Ethernet", "Fake Gigabit Ethernet", IsHardware: true, IsConnected: true, received, sent),
            new NetworkAdapterReading(WifiId, "Wi-Fi", "Fake Wi-Fi 6", IsHardware: true, IsConnected: false, 0, 0),
        ];
    }
}
