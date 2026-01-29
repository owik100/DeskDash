namespace DeskDash.API.Models.Widgets.Data;

/// <summary>
/// Data for volume and mute state widgets.
/// </summary>
public class AudioVolumeData : WidgetData
{
    /// <summary>
    /// Current volume level (0-100).
    /// </summary>
    public int Volume { get; set; }

    /// <summary>
    /// Whether the audio is currently muted.
    /// </summary>
    public bool IsMuted { get; set; }

    /// <summary>
    /// ID of the current audio device.
    /// </summary>
    public string DeviceId { get; set; } = string.Empty;

    /// <summary>
    /// Display name of the current audio device.
    /// </summary>
    public string DeviceName { get; set; } = string.Empty;
}
