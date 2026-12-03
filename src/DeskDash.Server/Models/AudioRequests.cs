namespace DeskDash.Server.Models
{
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
