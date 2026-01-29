namespace DeskDash.API.Models.Widgets.Actions;

/// <summary>
/// Action to explicitly set the mute state.
/// </summary>
public class SetMuteAction : WidgetAction
{
    /// <summary>
    /// Desired mute state (true = muted, false = unmuted).
    /// </summary>
    public bool Mute { get; set; }

    /// <summary>
    /// Optional: Specific device ID to control.
    /// If null, controls the default audio device.
    /// </summary>
    public string? DeviceId { get; set; }
}
