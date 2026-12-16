using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// cpu.*, ram.* and gpu.N.* (usage, temperature, video memory, power, fan) from <see cref="ISystemMetricsSource"/>, every second.
/// The GPU keys are created for the adapters found at startup; their descriptions name the card
/// ("Usage of GPU 0, NVIDIA GeForce RTX 4060: ..."), so a computer with two GPUs shows which is which. A card that
/// can't report its usage or temperature (no sensor) has that key marked unsupported, with the card's name.
/// </summary>
public sealed class SystemMetricsProvider : IDataProvider
{
    private readonly ISystemMetricsSource _source;

    public SystemMetricsProvider(ISystemMetricsSource source)
    {
        _source = source;

        var gpus = source.Read().Gpus;
        List<DataKeyInfo> keys =
        [
            new("cpu.usage", DataValueType.Number, "Total CPU usage", "%", 0, Feature: PlatformFeature.CpuUsage),
            new("cpu.temp", DataValueType.Number, "CPU temperature", "°C", 0, Feature: PlatformFeature.CpuTemperature),
            new("cpu.power", DataValueType.Number, "Power drawn by the CPU package", "W", 0, Feature: PlatformFeature.CpuPower),
            new("cpu.fan", DataValueType.Number, "Speed of the CPU cooler's fan (the motherboard fan chosen as the CPU's)", "rpm", 0, Feature: PlatformFeature.CpuFan),
            new("ram.usage", DataValueType.Number, "Physical memory in use", "%", 0, Feature: PlatformFeature.RamUsage),
            new("ram.used", DataValueType.Number, "Physical memory in use", "B", 0, Feature: PlatformFeature.RamUsage, MaxKey: "ram.total"),
            new("ram.total", DataValueType.Number, "Total physical memory", "B", 0, Feature: PlatformFeature.RamUsage, Constant: true),
        ];
        foreach (var gpu in gpus)
        {
            var i = gpu.Index;
            var card = string.IsNullOrWhiteSpace(gpu.Name) ? $"GPU {i}" : $"GPU {i}, {gpu.Name.Trim()}";
            keys.Add(new($"gpu.{i}.name", DataValueType.String, $"Name of {card}", Feature: PlatformFeature.GpuUsage));
            keys.Add(new($"gpu.{i}.usage", DataValueType.Number, $"Usage of {card}: its busiest engine, as in Task Manager", "%", 0, Feature: PlatformFeature.GpuUsage,
                Unsupported: gpu.HasUsage ? null : $"{card} does not report its usage"));
            keys.Add(new($"gpu.{i}.temp", DataValueType.Number, $"Temperature of {card}", "°C", 0, Feature: PlatformFeature.GpuTemperature,
                Unsupported: gpu.HasTemperature ? null : $"{card} has no temperature sensor DeskDash can read"));
            var noMemory = gpu.HasMemory ? null : $"{card} {gpu.NoMemoryReason ?? NoOwnMemory}";
            keys.Add(new($"gpu.{i}.memory.usage", DataValueType.Number, $"Video memory in use on {card}", "%", 0, Feature: PlatformFeature.GpuMemory, Unsupported: noMemory));
            keys.Add(new($"gpu.{i}.memory.used", DataValueType.Number, $"Video memory in use on {card}", "B", 0, Feature: PlatformFeature.GpuMemory,
                MaxKey: $"gpu.{i}.memory.total", Unsupported: noMemory));
            keys.Add(new($"gpu.{i}.memory.total", DataValueType.Number, $"Video memory of {card}", "B", 0, Feature: PlatformFeature.GpuMemory,
                Constant: true, Unsupported: noMemory));
            keys.Add(new($"gpu.{i}.power", DataValueType.Number, $"Power drawn by {card}", "W", 0, Feature: PlatformFeature.GpuPower,
                Unsupported: gpu.HasPower ? null : $"{card} does not report its power draw"));
            keys.Add(new($"gpu.{i}.fan.rpm", DataValueType.Number, $"Fan speed of {card} (its fastest fan; 0 while the fans stop on a cool card)", "rpm", 0,
                Feature: PlatformFeature.GpuFan, Unsupported: gpu.HasFanRpm ? null : $"{card} has no fan speed DeskDash can read"));
            keys.Add(new($"gpu.{i}.fan.percent", DataValueType.Number, $"How fast the fan of {card} is set to run", "%", 0,
                Feature: PlatformFeature.GpuFan, Unsupported: gpu.HasFanPercent ? null : $"{card} does not report how fast its fan is set to run"));
        }

        Keys = keys;
    }

    /// <summary>Why a card has no video memory keys, unless the platform says otherwise.</summary>
    public const string NoOwnMemory = "has no video memory of its own DeskDash can read: an integrated GPU uses the computer's memory";

    public string Name => "system";

    public IReadOnlyList<DataKeyInfo> Keys { get; }

    public TimeSpan Interval => TimeSpan.FromSeconds(1);

    public void Collect(IDataStore store)
    {
        var m = _source.Read();
        var values = new Dictionary<string, JsonNode?>
        {
            ["cpu.usage"] = m.CpuUsage,
            ["cpu.temp"] = m.CpuTemperature,
            ["cpu.power"] = m.CpuPower,
            ["cpu.fan"] = m.CpuFan,
            ["ram.usage"] = m.RamUsage,
            ["ram.used"] = m.RamUsedBytes,
            ["ram.total"] = m.RamTotalBytes,
        };

        foreach (var gpu in m.Gpus)
        {
            var prefix = $"gpu.{gpu.Index}";
            if (store.GetInfo($"{prefix}.usage") is null)
            {
                continue; // adapter appeared after startup; its keys are not registered
            }

            values[$"{prefix}.name"] = gpu.Name;
            values[$"{prefix}.usage"] = gpu.Usage;
            values[$"{prefix}.temp"] = gpu.Temperature;
            values[$"{prefix}.memory.usage"] = gpu is { MemoryUsedBytes: { } used, MemoryTotalBytes: > 0 and var total }
                ? Math.Clamp(used * 100.0 / total, 0, 100)
                : null;
            values[$"{prefix}.memory.used"] = gpu.MemoryUsedBytes;
            values[$"{prefix}.memory.total"] = gpu.MemoryTotalBytes;
            values[$"{prefix}.power"] = gpu.PowerWatts;
            values[$"{prefix}.fan.rpm"] = gpu.FanRpm;
            values[$"{prefix}.fan.percent"] = gpu.FanPercent is { } percent ? Math.Clamp(percent, 0, 100) : null;
        }

        store.Publish(values);
    }
}
