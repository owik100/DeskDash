namespace DeskDash.API.Models.Widgets.Data;

/// <summary>
/// Data for audio device selector widget.
/// </summary>
public class AudioDevicesData : WidgetData
{
    /// <summary>
    /// List of available audio devices.
    /// </summary>
    public List<AudioDeviceInfo> Devices { get; set; } = new();

    /// <summary>
    /// ID of the currently selected default device.
    /// </summary>
    public string? DefaultDeviceId { get; set; }
}

/// <summary>
/// Information about a single audio device.
/// </summary>
public class AudioDeviceInfo
{
    /// <summary>
    /// Unique identifier for the device.
    /// </summary>
    public string Id { get; set; } = string.Empty;

    /// <summary>
    /// Display name of the device.
    /// </summary>
    public string Name { get; set; } = string.Empty;

    /// <summary>
    /// Whether this is the current default device.
    /// </summary>
    public bool IsDefault { get; set; }

    /// <summary>
    /// Device state (e.g., "Active", "Disabled").
    /// </summary>
    public string State { get; set; } = string.Empty;
}
