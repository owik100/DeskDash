namespace DeskDash.Server.Models.Widgets;

/// <summary>
/// Defines all available widget types in the system.
/// </summary>
public enum WidgetType
{
    // ============ System Monitoring ============

    /// <summary>
    /// Displays CPU usage percentage.
    /// </summary>
    CpuUsage,

    /// <summary>
    /// Displays CPU temperature.
    /// </summary>
    CpuTemperature,

    /// <summary>
    /// Displays GPU usage percentage.
    /// </summary>
    GpuUsage,

    /// <summary>
    /// Displays GPU temperature.
    /// </summary>
    GpuTemperature,

    /// <summary>
    /// Displays RAM usage percentage.
    /// </summary>
    RamUsage,

    // ============ Audio Control ============

    /// <summary>
    /// Interactive volume slider control.
    /// </summary>
    VolumeSlider,

    /// <summary>
    /// Toggle button for mute/unmute.
    /// </summary>
    MuteToggle,

    /// <summary>
    /// Dropdown/selector for audio output device.
    /// </summary>
    AudioDeviceSelector,

    // ============ Composite Widgets ============

    /// <summary>
    /// Combined view showing all system metrics.
    /// </summary>
    SystemOverview,

    // ============ Future/Custom ============

    /// <summary>
    /// Custom widget type for extensibility.
    /// </summary>
    Custom
}
