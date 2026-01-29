namespace DeskDash.API.Models.Widgets.Actions;

/// <summary>
/// Action to set the audio volume level.
/// </summary>
public class SetVolumeAction : WidgetAction
{
    /// <summary>
    /// Target volume level (0-100).
    /// </summary>
    public int Volume { get; set; }

    /// <summary>
    /// Optional: Specific device ID to control.
    /// If null, controls the default audio device.
    /// </summary>
    public string? DeviceId { get; set; }
}
