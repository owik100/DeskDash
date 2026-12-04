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

/// <summary>
/// Warning and critical levels for a numeric key; higher values are worse. The server computes the status from the
/// levels; the rest says how clients show it, the same in every widget of the key.
/// </summary>
/// <param name="WarningColor">A palette name of the clients ("rose") or "#hex"; null: the theme's warning color.</param>
/// <param name="CriticalColor">As <paramref name="WarningColor"/>; null: the theme's critical color.</param>
/// <param name="Blink">Clients blink the widget: slowly at warning, faster at critical.</param>
public sealed record Threshold(
    double Warning,
    double Critical,
    string? WarningColor = null,
    string? CriticalColor = null,
    bool Blink = true)
{
    /// <summary>
    /// A color clients can show: "#" with 3, 6 or 8 hex digits, or a palette name (lowercase letters; a name a client
    /// does not know falls back to the theme's color).
    /// </summary>
    public static bool IsColor(string? text) =>
        text is not null && System.Text.RegularExpressions.Regex.IsMatch(
            text, "^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|[a-z]{1,20})$");
}
