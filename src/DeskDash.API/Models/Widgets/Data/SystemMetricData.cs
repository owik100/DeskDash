namespace DeskDash.API.Models.Widgets.Data;

/// <summary>
/// Data for single system metric widgets (CPU usage, GPU temp, etc.).
/// </summary>
public class SystemMetricData : WidgetData
{
    /// <summary>
    /// The metric value (percentage for usage, degrees for temperature).
    /// </summary>
    public float Value { get; set; }

    /// <summary>
    /// Display unit (e.g., "%", "°C", "°F").
    /// </summary>
    public string Unit { get; set; } = string.Empty;

    /// <summary>
    /// Current status based on thresholds: "normal", "warning", "critical".
    /// </summary>
    public string Status { get; set; } = "normal";
}
