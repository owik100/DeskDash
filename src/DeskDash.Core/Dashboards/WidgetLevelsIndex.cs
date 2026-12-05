using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Data;

namespace DeskDash.Core.Dashboards;

/// <summary>
/// Collects the warning and critical levels widgets set in their config ({ "warning": 80, "critical": 95 }), per data
/// key they show (bind "value"), for <see cref="IDataStore.SetWidgetLevels"/>. The levels live in the dashboard, so
/// the same key can be calm on one widget and red on another; the server still computes the status, so every client
/// shows the same.
/// </summary>
public static class WidgetLevelsIndex
{
    public const string ValueSlot = "value";
    public const string WarningField = "warning";
    public const string CriticalField = "critical";

    /// <summary>
    /// Data key → the levels of every widget showing it. Widgets without a "value" bind or without any level are left
    /// out; a level that is not a number counts as not set.
    /// </summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<WidgetLevels>> From(IEnumerable<Dashboard> dashboards)
    {
        ArgumentNullException.ThrowIfNull(dashboards);
        var result = new Dictionary<string, List<WidgetLevels>>(StringComparer.Ordinal);
        foreach (var dashboard in dashboards)
        {
            foreach (var widget in dashboard.Pages.SelectMany(p => p.Widgets))
            {
                if (!widget.Bind.TryGetValue(ValueSlot, out var key) || widget.Config is not { } config)
                {
                    continue;
                }

                var warning = Number(config, WarningField);
                var critical = Number(config, CriticalField);
                if (warning is null && critical is null)
                {
                    continue;
                }

                if (!result.TryGetValue(key, out var list))
                {
                    list = [];
                    result[key] = list;
                }

                list.Add(new WidgetLevels(Reference(dashboard.Id, widget.Id), warning, critical));
            }
        }

        return result.ToDictionary(p => p.Key, p => (IReadOnlyList<WidgetLevels>)p.Value, StringComparer.Ordinal);
    }

    /// <summary>How a widget is named in a value's statuses: "{dashboardId}/{widgetId}" (widget ids are unique per dashboard).</summary>
    public static string Reference(string dashboardId, string widgetId) => $"{dashboardId}/{widgetId}";

    private static double? Number(JsonObject config, string name) =>
        config.TryGetPropertyValue(name, out var node) && node is JsonValue value &&
        value.GetValueKind() == JsonValueKind.Number && value.TryGetValue<double>(out var number) && double.IsFinite(number)
            ? number
            : null;
}
