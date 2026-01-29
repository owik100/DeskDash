namespace DeskDash.API.Models.Widgets.Actions;

/// <summary>
/// Action to toggle the mute state.
/// </summary>
public class ToggleMuteAction : WidgetAction
{
    /// <summary>
    /// Optional: Specific device ID to control.
    /// If null, controls the default audio device.
    /// </summary>
    public string? DeviceId { get; set; }
}
