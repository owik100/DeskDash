using System.Text.Json;
using DeskDash.API.Models.Widgets;

namespace DeskDash.API.Models.Dashboard;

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

    /// <summary>
    /// Deserializes the Config to a specific configuration type.
    /// </summary>
    /// <typeparam name="T">The configuration type (e.g., UsageWidgetConfig, TemperatureWidgetConfig)</typeparam>
    /// <param name="options">Optional JSON serializer options</param>
    /// <returns>Deserialized config or null if Config is not set</returns>
    public T? GetConfig<T>(JsonSerializerOptions? options = null) where T : class
    {
        if (!Config.HasValue)
            return null;

        return Config.Value.Deserialize<T>(options);
    }
}
