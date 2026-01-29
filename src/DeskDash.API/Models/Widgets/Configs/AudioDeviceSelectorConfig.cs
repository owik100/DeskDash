namespace DeskDash.API.Models.Widgets.Configs;

/// <summary>
/// Configuration for audio device selector widget.
/// </summary>
public class AudioDeviceSelectorConfig
{
    /// <summary>
    /// Whether to show only active/enabled devices.
    /// </summary>
    public bool ShowOnlyActiveDevices { get; set; } = true;

    /// <summary>
    /// Whether to show device state (Active, Disabled, etc.).
    /// </summary>
    public bool ShowDeviceState { get; set; } = false;
}
