using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// system.uptime: seconds since the computer started, as Task Manager's Up time (sleep counts; with Windows' Fast
/// Startup a shutdown is not a fresh start). In whole minutes, so it changes once a minute.
/// </summary>
public sealed class UptimeProvider(Func<TimeSpan> sinceBoot) : IDataProvider
{
    public UptimeProvider()
        : this(() => TimeSpan.FromMilliseconds(Environment.TickCount64))
    {
    }

    public string Name => "uptime";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new("system.uptime", DataValueType.Number, "Time since the computer started, as Task Manager's Up time", "s", 0),
    ];

    public TimeSpan Interval => TimeSpan.FromSeconds(10);

    public void Collect(IDataStore store) =>
        store.Publish(new Dictionary<string, JsonNode?> { ["system.uptime"] = Math.Floor(sinceBoot().TotalMinutes) * 60 });
}

/// <summary>
/// battery.level, .plugged and .remaining (the time left on battery, in whole minutes; none while plugged in, when it
/// doesn't run out), every 2 seconds so plugging in shows at once. Empty on a computer without a battery, whose
/// <see cref="PlatformFeature.Battery"/> is unsupported.
/// </summary>
public sealed class BatteryProvider(IBatterySource source) : IDataProvider
{
    public string Name => "battery";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new("battery.level", DataValueType.Number, "Charge of the computer's battery", "%", 0, Feature: PlatformFeature.Battery),
        new("battery.plugged", DataValueType.Bool, "Whether the computer is plugged in (on mains power)", Feature: PlatformFeature.Battery),
        new("battery.remaining", DataValueType.Number, "Time left on battery, as Windows estimates it; none while plugged in", "s", 0, Feature: PlatformFeature.Battery),
    ];

    public TimeSpan Interval => TimeSpan.FromSeconds(2);

    public void Collect(IDataStore store)
    {
        var battery = source.Read();
        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["battery.level"] = battery?.Level,
            ["battery.plugged"] = battery?.Plugged,
            ["battery.remaining"] = battery is { Plugged: not true, Remaining: { } left } ? Math.Floor(left.TotalMinutes) * 60 : null,
        });
    }
}
