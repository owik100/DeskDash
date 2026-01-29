namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for temperature-based widgets (CPU, GPU temperature).
/// </summary>
public class TemperatureWidgetConfig
{
    /// <summary>
    /// Temperature unit: "C" for Celsius, "F" for Fahrenheit.
    /// </summary>
    public string Unit { get; set; } = "C";

    /// <summary>
    /// Whether to show a historical temperature graph.
    /// </summary>
    public bool ShowGraph { get; set; } = false;

    /// <summary>
    /// Number of seconds of history to display in the graph.
    /// </summary>
    public int GraphHistorySeconds { get; set; } = 60;

    /// <summary>
    /// Temperature threshold for warning state in configured unit (null = disabled).
    /// </summary>
    public int? WarningThreshold { get; set; } = 70;

    /// <summary>
    /// Temperature threshold for critical state in configured unit (null = disabled).
    /// </summary>
    public int? CriticalThreshold { get; set; } = 85;
}
