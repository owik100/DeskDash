using System.Text.Json.Nodes;

namespace DeskDash.Core.Data;

/// <summary>
/// Latest value of every data key. Providers publish into it; HTTP and SignalR read from it and never
/// touch the hardware themselves.
/// </summary>
public interface IDataStore
{
    /// <summary>Registered keys, in registration order.</summary>
    IReadOnlyList<DataKeyInfo> Keys { get; }

    /// <summary>Adds keys to the store. A key cannot be both a leaf and a prefix of another key.</summary>
    void Register(IEnumerable<DataKeyInfo> keys);

    /// <summary>Takes keys out of the store with their values; ones that are not registered are ignored.</summary>
    void Unregister(IEnumerable<string> keys);

    DataKeyInfo? GetInfo(string key);

    /// <summary>Current value of a key, or null when the key is not registered.</summary>
    DataValue? Get(string key);

    /// <summary>Current values of all registered keys matching any of the patterns.</summary>
    IReadOnlyDictionary<string, DataValue> Snapshot(IEnumerable<string> patterns);

    /// <summary>
    /// Publishes new values. Numbers are rounded to the key's precision; a value counts as changed when it
    /// differs as JSON, when its widget statuses change, or when it was stale. Raises <see cref="Changed"/> once.
    /// </summary>
    /// <returns>Keys whose value changed.</returns>
    IReadOnlyCollection<string> Publish(IEnumerable<KeyValuePair<string, JsonNode?>> values);

    /// <summary>Marks values as stale (the source stopped responding). Raises <see cref="Changed"/> for newly stale keys.</summary>
    void MarkStale(IEnumerable<string> keys);

    /// <summary>
    /// Replaces the warning and critical levels of the widgets, per data key (dashboards changed). Current values get
    /// their new widget statuses at once; raises <see cref="Changed"/> for keys whose statuses changed, so clients see
    /// the new colors without waiting for the next reading.
    /// </summary>
    void SetWidgetLevels(IReadOnlyDictionary<string, IReadOnlyList<WidgetLevels>> levels);

    /// <summary>
    /// Keys that changed in one <see cref="Publish"/>, <see cref="MarkStale"/> or <see cref="SetWidgetLevels"/> call.
    /// Raised outside any lock.
    /// </summary>
    event Action<IReadOnlyCollection<string>>? Changed;
}
