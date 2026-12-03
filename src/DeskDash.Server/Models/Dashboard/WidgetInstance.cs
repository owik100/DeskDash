using System.Text.Json;
using DeskDash.Server.Models.Widgets;

namespace DeskDash.Server.Models.Dashboard;

/// <summary>
/// Represents a single widget instance placed on a dashboard.
/// </summary>
public class WidgetInstance
{
    /// <summary>
    /// Unique identifier for this widget instance.
    /// Used to map real-time data to the correct widget.
    /// </summary>
    public string Id { get; set; } = Guid.NewGuid().ToString();

    /// <summary>
    /// The type of widget (determines behavior and data structure).
    /// </summary>
    public WidgetType Type { get; set; }

    /// <summary>
    /// Optional display name override for this widget instance.
    /// </summary>
    public string? DisplayName { get; set; }

    /// <summary>
    /// Position and size of the widget in the grid layout.
    /// </summary>
    public WidgetPosition Position { get; set; } = new();

    /// <summary>
    /// Widget-specific configuration stored as JSON.
    /// The schema depends on the WidgetType.
    /// </summary>
    public JsonElement? Config { get; set; }
}
