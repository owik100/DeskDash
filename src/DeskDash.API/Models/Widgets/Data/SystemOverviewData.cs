namespace DeskDash.API.Models.Widgets.Data;

/// <summary>
/// Data for the system overview composite widget.
/// </summary>
public class SystemOverviewData : WidgetData
{
    /// <summary>
    /// CPU usage percentage (0-100).
    /// </summary>
    public float CpuUsage { get; set; }

    /// <summary>
    /// CPU temperature in the configured unit.
    /// </summary>
    public float CpuTemperature { get; set; }

    /// <summary>
    /// GPU usage percentage (0-100).
    /// </summary>
    public float GpuUsage { get; set; }

    /// <summary>
    /// GPU temperature in the configured unit.
    /// </summary>
    public float GpuTemperature { get; set; }

    /// <summary>
    /// RAM usage percentage (0-100).
    /// </summary>
    public float RamUsage { get; set; }

    /// <summary>
    /// Temperature unit being used ("°C" or "°F").
    /// </summary>
    public string TemperatureUnit { get; set; } = "°C";
}
