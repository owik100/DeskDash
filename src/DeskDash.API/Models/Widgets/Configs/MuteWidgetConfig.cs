namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for mute toggle widget.
/// </summary>
public class MuteWidgetConfig
{
    /// <summary>
    /// Whether to display the current audio device name.
    /// </summary>
    public bool ShowDeviceName { get; set; } = false;

    /// <summary>
    /// Specific audio device ID to control (null = default device).
    /// </summary>
    public string? DeviceId { get; set; }
}
