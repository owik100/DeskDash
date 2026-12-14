using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// cpu.*, ram.* and gpu.N.* from <see cref="ISystemMetricsSource"/>, every second.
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
        }

        Keys = keys;
    }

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
        }

        store.Publish(values);
    }
}
