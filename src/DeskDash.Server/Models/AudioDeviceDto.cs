using DeskDash.Core.Platform;

namespace DeskDash.Server.Models
{
    /// <summary>
    /// Audio device information (old /audio endpoints).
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
        /// Device state; only active devices are listed, so always "Active"
        /// </summary>
        public string State { get; set; } = string.Empty;

        public static AudioDeviceDto From(AudioDevice device) => new()
        {
            Id = device.Id,
            Name = device.Name,
            IsDefault = device.IsDefault,
            State = "Active",
        };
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

        public static AudioDevicesListDto From(IReadOnlyList<AudioDevice> devices, DateTime timestamp) => new()
        {
            Devices = devices.Select(AudioDeviceDto.From).ToList(),
            DefaultDeviceId = devices.FirstOrDefault(d => d.IsDefault)?.Id,
            Timestamp = timestamp,
        };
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

        public static VolumeInfoDto From(AudioVolume volume, DateTime timestamp) => new()
        {
            Volume = volume.Level,
            IsMuted = volume.IsMuted,
            DeviceName = volume.DeviceName,
            Timestamp = timestamp,
        };
    }
}
