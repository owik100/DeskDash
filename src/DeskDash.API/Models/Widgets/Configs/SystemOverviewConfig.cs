namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for system overview composite widget.
/// </summary>
public class SystemOverviewConfig
{
    /// <summary>
    /// Whether to show CPU metrics.
    /// </summary>
    public bool ShowCpu { get; set; } = true;

    /// <summary>
    /// Whether to show GPU metrics.
    /// </summary>
    public bool ShowGpu { get; set; } = true;

    /// <summary>
    /// Whether to show RAM metrics.
    /// </summary>
    public bool ShowRam { get; set; } = true;

    /// <summary>
    /// Whether to show temperatures alongside usage.
    /// </summary>
    public bool ShowTemperatures { get; set; } = true;

    /// <summary>
    /// Temperature unit: "C" for Celsius, "F" for Fahrenheit.
    /// </summary>
    public string TemperatureUnit { get; set; } = "C";

    /// <summary>
    /// Layout style: "compact", "detailed", "minimal".
    /// </summary>
    public string Layout { get; set; } = "compact";
}
