using System.Text.Json.Nodes;

namespace DeskDash.Core.Data;

/// <summary>
/// The last readings of every number key, one a second (also while the value stays the same), for charts: a client
/// gets them when it subscribes, so its chart is full at once instead of filling for a minute after the app opens or
/// the connection comes back. In memory only, for <see cref="Length"/>.
/// </summary>
public sealed class DataHistory
{
    /// <summary>How long readings are kept: the phone's chart minute and a little more.</summary>
    public static readonly TimeSpan Length = TimeSpan.FromSeconds(70);

    private readonly Dictionary<string, List<HistoryReading>> _keys = new(StringComparer.Ordinal);
    private readonly Lock _gate = new();

    /// <summary>
    /// Writes the current value of every number key for this second (a second written again keeps the newer value).
    /// A key without a value, or with a stale one, gets nothing: the chart shows a gap there.
    /// When the clock was set back, the readings now "in the future" are dropped: kept, they would stay until the clock
    /// caught up again and break the order the charts read them in.
    /// </summary>
    public void Sample(IDataStore store, DateTimeOffset now)
    {
        var second = now.ToUnixTimeSeconds();
        var oldest = second - (long)Length.TotalSeconds;
        lock (_gate)
        {
            foreach (var info in store.Keys)
            {
                if (info.Type != DataValueType.Number)
                {
                    continue;
                }

                if (!_keys.TryGetValue(info.Key, out var readings))
                {
                    readings = [];
                    _keys[info.Key] = readings;
                }

                readings.RemoveAll(r => r.Second <= oldest || r.Second > second);
                if (store.Get(info.Key) is { Stale: false, Value: JsonValue json } && json.TryGetValue<double>(out var number))
                {
                    if (readings.Count > 0 && readings[^1].Second == second)
                    {
                        readings[^1] = new HistoryReading(second, number);
                    }
                    else
                    {
                        readings.Add(new HistoryReading(second, number));
                    }
                }
            }
        }
    }

    /// <summary>The kept readings of a key, oldest first; empty for a key without any.</summary>
    public IReadOnlyList<HistoryReading> Get(string key)
    {
        lock (_gate)
        {
            return _keys.TryGetValue(key, out var readings) ? [.. readings] : [];
        }
    }
}

/// <param name="Second">Unix time in seconds.</param>
public readonly record struct HistoryReading(long Second, double Value);
