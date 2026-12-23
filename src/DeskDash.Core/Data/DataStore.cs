using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DeskDash.Core.Data;

/// <inheritdoc />
public sealed class DataStore : IDataStore
{
    private readonly Lock _gate = new();
    private readonly List<DataKeyInfo> _keys = [];
    private readonly Dictionary<string, DataKeyInfo> _infos = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DataValue> _values = new(StringComparer.Ordinal);
    private readonly TimeProvider _time;
    private Dictionary<string, IReadOnlyList<WidgetLevels>> _levels = new(StringComparer.Ordinal);

    public DataStore(TimeProvider time)
    {
        _time = time;
    }

    public void SetWidgetLevels(IReadOnlyDictionary<string, IReadOnlyList<WidgetLevels>> levels)
    {
        ArgumentNullException.ThrowIfNull(levels);
        var changed = new List<string>();
        lock (_gate)
        {
            // A copy, so a caller changing its lists later can't change statuses behind the lock.
            _levels = levels.ToDictionary(p => p.Key, p => (IReadOnlyList<WidgetLevels>)[.. p.Value], StringComparer.Ordinal);
            foreach (var (key, current) in _values.ToList())
            {
                if (current.Timestamp is null)
                {
                    continue;
                }

                var widgets = WidgetsOf(key, current.Value);
                if (!DataValue.SameWidgets(widgets, current.Widgets))
                {
                    _values[key] = current with { Widgets = widgets };
                    changed.Add(key);
                }
            }
        }

        Raise(changed);
    }

    public event Action<IReadOnlyCollection<string>>? Changed;

    public IReadOnlyList<DataKeyInfo> Keys
    {
        get
        {
            lock (_gate)
            {
                return [.. _keys];
            }
        }
    }

    public void Register(IEnumerable<DataKeyInfo> keys)
    {
        lock (_gate)
        {
            foreach (var info in keys)
            {
                if (!DataKeys.IsValidKey(info.Key))
                {
                    throw new ArgumentException($"Invalid data key: '{info.Key}'", nameof(keys));
                }

                if (_infos.ContainsKey(info.Key))
                {
                    throw new InvalidOperationException($"Data key already registered: '{info.Key}'");
                }

                var clash = _keys.FirstOrDefault(k => DataKeys.Overlap(k.Key, info.Key));
                if (clash is not null)
                {
                    throw new InvalidOperationException(
                        $"Data key '{info.Key}' clashes with '{clash.Key}': a key is either a leaf or a prefix, never both");
                }

                _keys.Add(info);
                _infos[info.Key] = info;
                _values[info.Key] = DataValue.Empty;
            }
        }
    }

    public void Unregister(IEnumerable<string> keys)
    {
        lock (_gate)
        {
            foreach (var key in keys)
            {
                if (_infos.Remove(key, out var info))
                {
                    _keys.Remove(info);
                    _values.Remove(key);
                }
            }
        }
    }

    public DataKeyInfo? GetInfo(string key)
    {
        lock (_gate)
        {
            return _infos.GetValueOrDefault(key);
        }
    }

    public DataValue? Get(string key)
    {
        lock (_gate)
        {
            return _values.GetValueOrDefault(key);
        }
    }

    public IReadOnlyDictionary<string, DataValue> Snapshot(IEnumerable<string> patterns)
    {
        var list = patterns.ToList();
        lock (_gate)
        {
            var result = new Dictionary<string, DataValue>(StringComparer.Ordinal);
            foreach (var info in _keys)
            {
                if (list.Exists(p => DataKeys.Matches(p, info.Key)))
                {
                    result[info.Key] = _values[info.Key];
                }
            }

            return result;
        }
    }

    public IReadOnlyCollection<string> Publish(IEnumerable<KeyValuePair<string, JsonNode?>> values)
    {
        var changed = new List<string>();
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            foreach (var (key, raw) in values)
            {
                var info = _infos.GetValueOrDefault(key)
                    ?? throw new InvalidOperationException($"Data key not registered: '{key}'");

                var value = Normalize(info, raw);
                var widgets = WidgetsOf(key, value);
                var current = _values[key];

                if (!current.Stale && current.Timestamp is not null && DataValue.SameWidgets(current.Widgets, widgets) &&
                    JsonNode.DeepEquals(current.Value, value))
                {
                    continue;
                }

                _values[key] = new DataValue(value, widgets, Stale: false, now);
                changed.Add(key);
            }
        }

        Raise(changed);
        return changed;
    }

    public void MarkStale(IEnumerable<string> keys)
    {
        var changed = new List<string>();
        lock (_gate)
        {
            foreach (var key in keys)
            {
                if (_values.TryGetValue(key, out var current) && !current.Stale && current.Timestamp is not null)
                {
                    _values[key] = current with { Stale = true };
                    changed.Add(key);
                }
            }
        }

        Raise(changed);
    }

    private void Raise(List<string> changed)
    {
        if (changed.Count > 0)
        {
            Changed?.Invoke(changed);
        }
    }

    /// <summary>Rounds numbers to the key's precision; other values are kept as they are (deep-cloned).</summary>
    private static JsonNode? Normalize(DataKeyInfo info, JsonNode? value)
    {
        if (value is null)
        {
            return null;
        }

        if (value is JsonValue && value.GetValueKind() == JsonValueKind.Number)
        {
            var number = double.Parse(value.ToJsonString(), CultureInfo.InvariantCulture);
            if (info.Precision is { } precision)
            {
                number = Math.Round(number, precision, MidpointRounding.AwayFromZero);
            }

            return JsonValue.Create(number);
        }

        return value.DeepClone();
    }

    /// <summary>The widgets of the key whose levels the (rounded) value reaches; null when none does.</summary>
    private Dictionary<string, DataStatus>? WidgetsOf(string key, JsonNode? value)
    {
        if (!_levels.TryGetValue(key, out var levels) || value is not JsonValue v ||
            v.GetValueKind() != JsonValueKind.Number)
        {
            return null;
        }

        var number = v.GetValue<double>();
        Dictionary<string, DataStatus>? result = null;
        foreach (var widget in levels)
        {
            var status = widget.StatusOf(number);
            if (status != DataStatus.Normal)
            {
                result ??= new Dictionary<string, DataStatus>(StringComparer.Ordinal);
                result[widget.Widget] = status;
            }
        }

        return result;
    }
}
