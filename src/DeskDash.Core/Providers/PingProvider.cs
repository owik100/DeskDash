using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// net.ping.time (ms), net.ping.loss (% of the last <see cref="Window"/> attempts without an answer; before that many,
/// the missing ones count as answered) and net.ping.host: one
/// ping a second to the host from the settings (Network.PingHost), "" for none.
/// <para>
/// On demand only: it sends packets out of the computer, so it runs while a phone or the panel shows one of its keys
/// (<see cref="DataCost.OnDemand"/>). The loss starts again after a gap of more than <see cref="MaxGap"/> (nobody
/// watched, or the PC slept) and when the host changes, so old attempts don't count.
/// </para>
/// </summary>
public sealed class PingProvider : IDataProvider
{
    /// <summary>How many attempts the loss counts: the last minute.</summary>
    public const int Window = 60;

    /// <summary>The longest wait for an answer; a later one counts as lost.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(1);

    /// <summary>A longer gap between two attempts starts the loss again.</summary>
    public static readonly TimeSpan MaxGap = TimeSpan.FromSeconds(5);

    private readonly IPingSource _source;
    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private readonly Queue<bool> _answered = new();
    private string _host;
    private string _lastHost = "";
    private DateTimeOffset? _lastTime;

    /// <param name="host">The host name or address to ping; "" for none.</param>
    public PingProvider(IPingSource source, TimeProvider time, string host)
    {
        _source = source;
        _time = time;
        _host = (host ?? "").Trim();
        Keys =
        [
            new("net.ping.time", DataValueType.Number, "Time a ping takes to the host and back", "ms", 0, DataCost.OnDemand, PlatformFeature.Network),
            new("net.ping.loss", DataValueType.Number, "Share of the pings in the last minute that got no answer", "%", 0, DataCost.OnDemand, PlatformFeature.Network),
            new("net.ping.host", DataValueType.String, "The host that is pinged (Settings, Network)", Cost: DataCost.OnDemand, Feature: PlatformFeature.Network),
        ];
    }

    public string Name => "ping";

    public IReadOnlyList<DataKeyInfo> Keys { get; }

    public TimeSpan Interval => TimeSpan.FromSeconds(1);

    /// <summary>The pinged host; "" for none.</summary>
    public string Host
    {
        get
        {
            lock (_gate)
            {
                return _host;
            }
        }
    }

    /// <summary>Pings another host ("" for none) from the next attempt on; settings change it while running.</summary>
    public void SetHost(string host)
    {
        lock (_gate)
        {
            _host = (host ?? "").Trim();
        }
    }

    public void Collect(IDataStore store)
    {
        var host = Host;
        var now = _time.GetUtcNow();
        if (host != _lastHost || _lastTime is not { } last || now - last > MaxGap)
        {
            _answered.Clear();
        }

        _lastHost = host;
        _lastTime = now;
        if (host.Length == 0)
        {
            Publish(store, null, null, null);
            return;
        }

        double? time;
        try
        {
            time = _source.Send(host, Timeout);
        }
        catch (Exception)
        {
            time = null; // no network stack, a bad name: as good as no answer
        }

        _answered.Enqueue(time is not null);
        while (_answered.Count > Window)
        {
            _answered.Dequeue();
        }

        var lost = _answered.Count(a => !a);
        // Of a whole minute even before one has passed: one lost ping right after a start is 2%, not 100% of one.
        Publish(store, time, Math.Round(lost * 100.0 / Window), host);
    }

    private static void Publish(IDataStore store, double? time, double? loss, string? host) =>
        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["net.ping.time"] = time,
            ["net.ping.loss"] = loss,
            ["net.ping.host"] = host,
        });
}
