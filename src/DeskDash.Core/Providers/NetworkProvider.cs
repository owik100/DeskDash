using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// net.down and net.up (bits per second) and net.adapter, every second, from the adapters' byte counters.
/// <para>
/// Automatic (adapter ""): the physical adapters that are connected, added up; virtual ones (Hyper-V, WSL, VPN) are
/// left out, because their traffic also passes a physical card and would count twice. Otherwise only the chosen
/// adapter, by its id.
/// </para>
/// <para>
/// A speed needs two readings, so there is none for the first one, after the choice or the set of measured adapters
/// changes, after a counter went down (driver restart) and after a gap of more than <see cref="MaxGap"/> (sleep):
/// no spike, the next second counts again.
/// </para>
/// </summary>
public sealed class NetworkProvider : IDataProvider
{
    /// <summary>A longer gap between two readings gives no speed: the PC slept, or the server stalled.</summary>
    public static readonly TimeSpan MaxGap = TimeSpan.FromSeconds(5);

    private readonly INetworkSource _source;
    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private string _adapter;
    private Sample? _last;

    /// <param name="adapter">The id of the adapter to measure; "" for automatic.</param>
    public NetworkProvider(INetworkSource source, TimeProvider time, string adapter)
    {
        _source = source;
        _time = time;
        _adapter = adapter ?? "";
        Keys =
        [
            new("net.down", DataValueType.Number, "Download speed of the network", "bit/s", 0, Feature: PlatformFeature.Network),
            new("net.up", DataValueType.Number, "Upload speed of the network", "bit/s", 0, Feature: PlatformFeature.Network),
            new("net.adapter", DataValueType.String, "The network card the speed is measured on; several joined with \" + \"", Feature: PlatformFeature.Network),
        ];
    }

    public string Name => "network";

    public IReadOnlyList<DataKeyInfo> Keys { get; }

    public TimeSpan Interval => TimeSpan.FromSeconds(1);

    /// <summary>The id of the measured adapter; "" for automatic.</summary>
    public string Adapter
    {
        get
        {
            lock (_gate)
            {
                return _adapter;
            }
        }
    }

    /// <summary>Measures another adapter ("" for automatic) from the next reading on; settings change it while running.</summary>
    public void SetAdapter(string adapter)
    {
        lock (_gate)
        {
            _adapter = adapter ?? "";
        }
    }

    /// <summary>The adapters as the source lists them now, for the admin panel's choice.</summary>
    public IReadOnlyList<NetworkAdapterReading> Adapters() => _source.Read();

    public void Collect(IDataStore store)
    {
        var adapters = _source.Read();
        var now = _time.GetUtcNow();
        var choice = Adapter;

        List<NetworkAdapterReading> measured;
        string? name;
        if (choice.Length == 0)
        {
            measured = adapters.Where(a => a.IsHardware && a.IsConnected).ToList();
            name = measured.Count == 0 ? null : string.Join(" + ", measured.Select(a => a.Name));
        }
        else
        {
            var chosen = adapters.FirstOrDefault(a => string.Equals(a.Id, choice, StringComparison.OrdinalIgnoreCase));
            measured = chosen is { IsConnected: true } ? [chosen] : [];
            name = chosen is null ? null : chosen.IsConnected ? chosen.Name : $"{chosen.Name} (not connected)";
        }

        double? down = null;
        double? up = null;
        Sample? sample = null;
        if (measured.Count > 0)
        {
            var ids = string.Join("|", measured.Select(a => a.Id)) + "#" + choice;
            sample = new Sample(now, ids, Sum(measured, a => a.BytesReceived), Sum(measured, a => a.BytesSent));
            if (_last is { } last && last.Ids == sample.Ids)
            {
                var seconds = (now - last.Time).TotalSeconds;
                if (seconds > 0 && now - last.Time <= MaxGap && sample.Received >= last.Received && sample.Sent >= last.Sent)
                {
                    down = Math.Round((sample.Received - last.Received) * 8 / seconds);
                    up = Math.Round((sample.Sent - last.Sent) * 8 / seconds);
                }
            }
        }

        _last = sample;
        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["net.down"] = down,
            ["net.up"] = up,
            ["net.adapter"] = name,
        });
    }

    private static ulong Sum(List<NetworkAdapterReading> adapters, Func<NetworkAdapterReading, ulong> bytes)
    {
        ulong total = 0;
        foreach (var adapter in adapters)
        {
            unchecked
            {
                total += bytes(adapter);
            }
        }

        return total;
    }

    /// <summary>One reading: when, which adapters (with the choice), and their counters added up.</summary>
    private sealed record Sample(DateTimeOffset Time, string Ids, ulong Received, ulong Sent);
}
