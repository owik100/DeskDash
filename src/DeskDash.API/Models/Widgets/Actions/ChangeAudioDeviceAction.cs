namespace DeskDash.API.Models.Widgets.Actions;

/// <summary>
/// Action to change the default audio output device.
/// </summary>
public class ChangeAudioDeviceAction : WidgetAction
{
    /// <summary>
    /// ID of the audio device to set as default.
    /// </summary>
    public string DeviceId { get; set; } = string.Empty;
}
