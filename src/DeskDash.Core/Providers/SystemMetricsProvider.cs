using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// cpu.*, ram.* and gpu.N.* from <see cref="ISystemMetricsSource"/>, every second.
/// The GPU keys are created for the adapters found at startup.
/// </summary>
public sealed class SystemMetricsProvider : IDataProvider
{
    private readonly ISystemMetricsSource _source;

    public SystemMetricsProvider(ISystemMetricsSource source)
    {
        _source = source;

        var gpuCount = source.Read().Gpus.Count;
        List<DataKeyInfo> keys =
        [
            new("cpu.usage", DataValueType.Number, "Total CPU usage", "%", 1, Feature: PlatformFeature.CpuUsage),
            new("cpu.temp", DataValueType.Number, "CPU temperature", "°C", 1, Feature: PlatformFeature.CpuTemperature),
            new("ram.usage", DataValueType.Number, "Physical memory in use", "%", 0, Feature: PlatformFeature.RamUsage),
            new("ram.used", DataValueType.Number, "Physical memory in use", "B", 0, Feature: PlatformFeature.RamUsage),
            new("ram.total", DataValueType.Number, "Total physical memory", "B", 0, Feature: PlatformFeature.RamUsage),
        ];
        for (var i = 0; i < gpuCount; i++)
        {
            keys.Add(new($"gpu.{i}.name", DataValueType.String, $"Name of graphics adapter {i}", Feature: PlatformFeature.GpuUsage));
            keys.Add(new($"gpu.{i}.usage", DataValueType.Number, $"Usage of graphics adapter {i}: its busiest engine, as in Task Manager", "%", 1, Feature: PlatformFeature.GpuUsage));
            keys.Add(new($"gpu.{i}.temp", DataValueType.Number, $"Temperature of graphics adapter {i}", "°C", 1, Feature: PlatformFeature.GpuTemperature));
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
