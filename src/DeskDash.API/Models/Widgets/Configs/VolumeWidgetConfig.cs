namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for volume slider widget.
/// </summary>
public class VolumeWidgetConfig
{
    /// <summary>
    /// Whether to display the current audio device name.
    /// </summary>
    public bool ShowDeviceName { get; set; } = true;

    /// <summary>
    /// Whether to show the numerical volume percentage.
    /// </summary>
    public bool ShowPercentage { get; set; } = true;

    /// <summary>
    /// Step size for volume adjustment (1-10).
    /// </summary>
    public int StepSize { get; set; } = 5;

    /// <summary>
    /// Specific audio device ID to control (null = default device).
    /// </summary>
    public string? DeviceId { get; set; }
}
