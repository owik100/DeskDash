namespace DeskDash.Core.Data;

/// <summary>
/// A source of data keys polled at a fixed interval. Each provider is polled from its own loop,
/// so one slow source does not delay the others, and no source is called from two threads at once.
/// </summary>
public interface IDataProvider
{
    /// <summary>Name used in logs.</summary>
    string Name { get; }

    /// <summary>Keys this provider publishes. Fixed for the provider's lifetime.</summary>
    IReadOnlyList<DataKeyInfo> Keys { get; }

    TimeSpan Interval { get; }

    /// <summary>Reads the source and publishes the values. Exceptions mark the provider's keys as stale.</summary>
    void Collect(IDataStore store);
}
