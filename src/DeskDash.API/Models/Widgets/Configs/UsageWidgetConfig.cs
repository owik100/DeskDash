namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for usage-based widgets (CPU, GPU, RAM usage).
/// </summary>
public class UsageWidgetConfig
{
    /// <summary>
    /// Whether to display the percentage value.
    /// </summary>
    public bool ShowPercentage { get; set; } = true;

    /// <summary>
    /// Whether to show a historical graph.
    /// </summary>
    public bool ShowGraph { get; set; } = false;

    /// <summary>
    /// Number of seconds of history to display in the graph.
    /// </summary>
    public int GraphHistorySeconds { get; set; } = 60;

    /// <summary>
    /// Usage percentage threshold for warning state (null = disabled).
    /// </summary>
    public int? WarningThreshold { get; set; } = 80;

    /// <summary>
    /// Usage percentage threshold for critical state (null = disabled).
    /// </summary>
    public int? CriticalThreshold { get; set; } = 95;
}
