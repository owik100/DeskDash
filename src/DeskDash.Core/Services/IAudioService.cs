using DeskDash.Core.Models;

namespace DeskDash.Core.Services
{
    /// <summary>
    /// Interface for audio device operations
    /// </summary>
    public interface IAudioService : IDisposable
    {
        /// <summary>
        /// Gets a list of all audio output devices
        /// </summary>
        AudioDevicesListDto GetOutputDevices();

        /// <summary>
        /// Sets the device as the default playback device
        /// </summary>
        bool SetDefaultDevice(string deviceId);

        /// <summary>
        /// Gets information about the current default device
        /// </summary>
        AudioDeviceDto? GetDefaultDevice();

        /// <summary>
        /// Gets volume information for the default device
        /// </summary>
        VolumeInfoDto? GetVolume();

        /// <summary>
        /// Sets the volume of the default device (0-100)
        /// </summary>
        bool SetVolume(int volume);

        /// <summary>
        /// Sets the mute state
        /// </summary>
        bool SetMute(bool mute);

        /// <summary>
        /// Toggles the mute state
        /// </summary>
        bool ToggleMute();
    }
}
