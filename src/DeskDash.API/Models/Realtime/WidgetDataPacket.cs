using DeskDash.API.Models.Widgets.Data;

namespace DeskDash.API.Models.Realtime;

/// <summary>
/// Real-time data packet sent via SignalR containing data for all widgets in a dashboard.
/// </summary>
public class WidgetDataPacket
{
    /// <summary>
    /// ID of the dashboard this data belongs to.
    /// </summary>
    public string DashboardId { get; set; } = string.Empty;

    /// <summary>
    /// UTC timestamp when this data was collected.
    /// </summary>
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Dictionary mapping widget IDs to their current data.
    /// Key: Widget instance ID
    /// Value: Widget-specific data (polymorphic)
    /// </summary>
    public Dictionary<string, WidgetData> WidgetData { get; set; } = new();
}
