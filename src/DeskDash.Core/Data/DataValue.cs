using System.Text.Json.Nodes;

namespace DeskDash.Core.Data;

/// <summary>Status of a numeric value against the warning and critical levels of a widget.</summary>
public enum DataStatus
{
    Normal,
    Warning,
    Critical,
}

/// <summary>Current value of a key.</summary>
/// <param name="Value">The value; null when unavailable or not read yet.</param>
/// <param name="Widgets">
/// Widget ("{dashboardId}/{widgetId}") → its status, for the widgets of this key whose levels the value reaches
/// (warning or critical; normal ones are left out to keep messages small). Null when there is none, e.g. the value is
/// not a number or no widget of the key has levels. The server computes it so every client shows the same.
/// </param>
/// <param name="Stale">True when the source stopped responding and the value is old.</param>
/// <param name="Timestamp">When the value last changed; null before the first read.</param>
public sealed record DataValue(
    JsonNode? Value,
    IReadOnlyDictionary<string, DataStatus>? Widgets,
    bool Stale,
    DateTimeOffset? Timestamp)
{
    public static DataValue Empty { get; } = new(null, null, false, null);

    /// <summary>
    /// Whether two widget status maps say the same (records compare dictionaries by reference); null and empty are the same.
    /// </summary>
    public static bool SameWidgets(IReadOnlyDictionary<string, DataStatus>? a, IReadOnlyDictionary<string, DataStatus>? b)
    {
        var countA = a?.Count ?? 0;
        var countB = b?.Count ?? 0;
        if (countA != countB)
        {
            return false;
        }

        return countA == 0 || a!.All(p => b!.TryGetValue(p.Key, out var status) && status == p.Value);
    }
}

/// <summary>
/// The warning and critical levels of one widget, for the key it shows; higher values are worse. Either level may be
/// left out (null).
/// </summary>
/// <param name="Widget">"{dashboardId}/{widgetId}", as clients find it in <see cref="DataValue.Widgets"/>.</param>
public sealed record WidgetLevels(string Widget, double? Warning, double? Critical)
{
    /// <summary>Critical when the value reaches critical, else warning when it reaches warning, else normal.</summary>
    public DataStatus StatusOf(double value) =>
        Critical is { } critical && value >= critical ? DataStatus.Critical
        : Warning is { } warning && value >= warning ? DataStatus.Warning
        : DataStatus.Normal;
}
