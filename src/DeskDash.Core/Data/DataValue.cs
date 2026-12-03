using System.Text.Json.Nodes;

namespace DeskDash.Core.Data;

/// <summary>Status of a numeric value against its configured thresholds.</summary>
public enum DataStatus
{
    Normal,
    Warning,
    Critical,
}

/// <summary>Current value of a key.</summary>
/// <param name="Value">The value; null when unavailable or not read yet.</param>
/// <param name="Status">Threshold status; null when the key has no thresholds or the value is not a number.</param>
/// <param name="Stale">True when the source stopped responding and the value is old.</param>
/// <param name="Timestamp">When the value last changed; null before the first read.</param>
public sealed record DataValue(JsonNode? Value, DataStatus? Status, bool Stale, DateTimeOffset? Timestamp)
{
    public static DataValue Empty { get; } = new(null, null, false, null);
}

/// <summary>Warning and critical levels for a numeric key; higher values are worse.</summary>
public sealed record Threshold(double Warning, double Critical);
