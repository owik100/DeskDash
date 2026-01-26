namespace DeskDash.API.Models
{
    /// <summary>
    /// Audio device information
    /// </summary>
    public class AudioDeviceDto
    {
        /// <summary>
        /// Unique device identifier
        /// </summary>
        public string Id { get; set; } = string.Empty;

        /// <summary>
        /// Friendly device name (e.g. "Speakers (Realtek Audio)")
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Whether this is currently the default playback device
        /// </summary>
        public bool IsDefault { get; set; }

        /// <summary>
        /// Device state (Active, Disabled, NotPresent, Unplugged)
        /// </summary>
        public string State { get; set; } = string.Empty;
    }

    /// <summary>
    /// List of audio devices with default device information
    /// </summary>
    public class AudioDevicesListDto
    {
        /// <summary>
        /// List of all output devices
        /// </summary>
        public List<AudioDeviceDto> Devices { get; set; } = new();

        /// <summary>
        /// ID of the current default device
        /// </summary>
        public string? DefaultDeviceId { get; set; }

        /// <summary>
        /// Data retrieval timestamp
        /// </summary>
        public DateTime Timestamp { get; set; }
    }

    /// <summary>
    /// Request to change the default audio device
    /// </summary>
    public class SetDefaultDeviceRequest
    {
        /// <summary>
        /// ID of the device to set as default
        /// </summary>
        public string DeviceId { get; set; } = string.Empty;
    }

    /// <summary>
    /// Volume information
    /// </summary>
    public class VolumeInfoDto
    {
        /// <summary>
        /// Volume level (0-100)
        /// </summary>
        public int Volume { get; set; }

        /// <summary>
        /// Whether the sound is muted
        /// </summary>
        public bool IsMuted { get; set; }

        /// <summary>
        /// Device name
        /// </summary>
        public string DeviceName { get; set; } = string.Empty;

        /// <summary>
        /// Timestamp
        /// </summary>
        public DateTime Timestamp { get; set; }
    }

    /// <summary>
    /// Request to set volume
    /// </summary>
    public class SetVolumeRequest
    {
        /// <summary>
        /// Volume level (0-100)
        /// </summary>
        public int Volume { get; set; }
    }

    /// <summary>
    /// Request to set mute state
    /// </summary>
    public class SetMuteRequest
    {
        /// <summary>
        /// Whether to mute
        /// </summary>
        public bool Mute { get; set; }
        /// <summary>
        /// Whether to toggle the current mute state
        /// </summary>
        public bool Toggle { get; set; }
    }
}
