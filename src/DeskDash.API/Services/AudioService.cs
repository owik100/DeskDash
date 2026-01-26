namespace DeskDash.API.Services
{
    using System.Runtime.InteropServices;
    using DeskDash.API.Models;
    using NAudio.CoreAudioApi;

    public class AudioService : IAudioService
    {
        private readonly ILogger<AudioService> _logger;
        private readonly MMDeviceEnumerator _deviceEnumerator;

        public AudioService(ILogger<AudioService> logger)
        {
            _logger = logger;
            _deviceEnumerator = new MMDeviceEnumerator();
            _logger.LogInformation("AudioService initialized");
        }

        /// <summary>
        /// Gets a list of all audio output devices (speakers, headphones, etc.)
        /// </summary>
        public AudioDevicesListDto GetOutputDevices()
        {
            var result = new AudioDevicesListDto
            {
                Timestamp = DateTime.UtcNow,
                Devices = new List<AudioDeviceDto>()
            };

            try
            {
                // Get default device
                MMDevice? defaultDevice = null;
                try
                {
                    defaultDevice = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                    result.DefaultDeviceId = defaultDevice.ID;
                }
                catch (COMException ex) when (ex.HResult == unchecked((int)0x80070490))
                {
                    _logger.LogWarning("No default audio output device found");
                }

                // Get all active output devices
                var devices = _deviceEnumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active);

                foreach (var device in devices)
                {
                    try
                    {
                        var deviceDto = new AudioDeviceDto
                        {
                            Id = device.ID,
                            Name = device.FriendlyName,
                            IsDefault = device.ID == result.DefaultDeviceId,
                            State = device.State.ToString()
                        };

                        result.Devices.Add(deviceDto);
                        _logger.LogDebug($"Found audio device: {device.FriendlyName} (ID: {device.ID})");
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning($"Error reading device info: {ex.Message}");
                    }
                }

                _logger.LogInformation($"Found {result.Devices.Count} audio output devices");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error enumerating audio devices: {ex.Message}");
            }

            return result;
        }

        /// <summary>
        /// Sets the device as the default playback device
        /// </summary>
        /// <param name="deviceId">ID of the device to set as default</param>
        /// <returns>True if the operation succeeded</returns>
        public bool SetDefaultDevice(string deviceId)
        {
            try
            {
                // Check if device exists
                var device = _deviceEnumerator.GetDevice(deviceId);
                if (device == null)
                {
                    _logger.LogWarning($"Device not found: {deviceId}");
                    return false;
                }

                _logger.LogInformation($"Setting default audio device to: {device.FriendlyName}");

                // Use IPolicyConfig to change the default device
                var policyConfig = new PolicyConfigClient();
                policyConfig.SetDefaultEndpoint(deviceId, Role.Multimedia);
                policyConfig.SetDefaultEndpoint(deviceId, Role.Communications);
                policyConfig.SetDefaultEndpoint(deviceId, Role.Console);

                _logger.LogInformation($"Default audio device changed to: {device.FriendlyName}");
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error setting default audio device: {ex.Message}");
                return false;
            }
        }

        /// <summary>
        /// Gets information about the current default device
        /// </summary>
        public AudioDeviceDto? GetDefaultDevice()
        {
            try
            {
                var device = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                return new AudioDeviceDto
                {
                    Id = device.ID,
                    Name = device.FriendlyName,
                    IsDefault = true,
                    State = device.State.ToString()
                };
            }
            catch (COMException ex) when (ex.HResult == unchecked((int)0x80070490))
            {
                _logger.LogWarning("No default audio output device found");
                return null;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error getting default audio device: {ex.Message}");
                return null;
            }
        }

        /// <summary>
        /// Gets volume information for the default device
        /// </summary>
        public VolumeInfoDto? GetVolume()
        {
            try
            {
                var device = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                var volume = (int)Math.Round(device.AudioEndpointVolume.MasterVolumeLevelScalar * 100);
                var isMuted = device.AudioEndpointVolume.Mute;

                return new VolumeInfoDto
                {
                    Volume = volume,
                    IsMuted = isMuted,
                    DeviceName = device.FriendlyName,
                    Timestamp = DateTime.UtcNow
                };
            }
            catch (COMException ex) when (ex.HResult == unchecked((int)0x80070490))
            {
                _logger.LogWarning("No default audio output device found");
                return null;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error getting volume: {ex.Message}");
                return null;
            }
        }

        /// <summary>
        /// Sets the volume of the default device (0-100)
        /// </summary>
        public bool SetVolume(int volume)
        {
            try
            {
                if (volume < 0 || volume > 100)
                {
                    _logger.LogWarning($"Invalid volume value: {volume}. Must be between 0 and 100.");
                    return false;
                }

                var device = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                device.AudioEndpointVolume.MasterVolumeLevelScalar = volume / 100f;

                _logger.LogInformation($"Volume set to {volume}% on {device.FriendlyName}");
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error setting volume: {ex.Message}");
                return false;
            }
        }

        /// <summary>
        /// Sets the mute state
        /// </summary>
        public bool SetMute(bool mute)
        {
            try
            {
                var device = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                device.AudioEndpointVolume.Mute = mute;

                _logger.LogInformation($"Mute set to {mute} on {device.FriendlyName}");
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error setting mute: {ex.Message}");
                return false;
            }
        }

        /// <summary>
        /// Toggles the mute state
        /// </summary>
        public bool ToggleMute()
        {
            try
            {
                var device = _deviceEnumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
                device.AudioEndpointVolume.Mute = !device.AudioEndpointVolume.Mute;

                _logger.LogInformation($"Mute toggled to {device.AudioEndpointVolume.Mute} on {device.FriendlyName}");

                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error toggling mute: {ex.Message}");
                return false;
            }
        }

        public void Dispose()
        {
            try
            {
                _deviceEnumerator?.Dispose();
                _logger.LogInformation("AudioService disposed");
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error disposing AudioService: {ex.Message}");
            }
        }
    }

    #region IPolicyConfig COM Interface

    /// <summary>
    /// COM Interface for changing the default audio device in Windows
    /// This is an undocumented Windows API, but used by many tools
    /// </summary>
    [ComImport]
    [Guid("F8679F50-850A-41CF-9C72-430F290290C8")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfig
    {
        [PreserveSig]
        int GetMixFormat(string pszDeviceName, IntPtr ppFormat);

        [PreserveSig]
        int GetDeviceFormat(string pszDeviceName, bool bDefault, IntPtr ppFormat);

        [PreserveSig]
        int ResetDeviceFormat(string pszDeviceName);

        [PreserveSig]
        int SetDeviceFormat(string pszDeviceName, IntPtr pEndpointFormat, IntPtr mixFormat);

        [PreserveSig]
        int GetProcessingPeriod(string pszDeviceName, bool bDefault, IntPtr pmftDefaultPeriod, IntPtr pmftMinimumPeriod);

        [PreserveSig]
        int SetProcessingPeriod(string pszDeviceName, IntPtr pmftPeriod);

        [PreserveSig]
        int GetShareMode(string pszDeviceName, IntPtr pMode);

        [PreserveSig]
        int SetShareMode(string pszDeviceName, IntPtr mode);

        [PreserveSig]
        int GetPropertyValue(string pszDeviceName, bool bFxStore, IntPtr key, IntPtr pv);

        [PreserveSig]
        int SetPropertyValue(string pszDeviceName, bool bFxStore, IntPtr key, IntPtr pv);

        [PreserveSig]
        int SetDefaultEndpoint(string pszDeviceName, Role role);

        [PreserveSig]
        int SetEndpointVisibility(string pszDeviceName, bool bVisible);
    }

    [ComImport]
    [Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    internal class PolicyConfigClient
    {
    }

    internal static class PolicyConfigExtensions
    {
        public static void SetDefaultEndpoint(this PolicyConfigClient client, string deviceId, Role role)
        {
            var policyConfig = (IPolicyConfig)client;
            int hr = policyConfig.SetDefaultEndpoint(deviceId, role);
            if (hr != 0)
            {
                Marshal.ThrowExceptionForHR(hr);
            }
        }
    }

    #endregion
}
