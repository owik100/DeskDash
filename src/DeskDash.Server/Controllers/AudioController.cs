using DeskDash.Core.Models;
using DeskDash.Server.Models;
using DeskDash.Core.Services;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Controllers
{
    [ApiController]
    [Route("[controller]")]
    public class AudioController : ControllerBase
    {
        private readonly IAudioService _audioService;
        private readonly ILogger<AudioController> _logger;

        public AudioController(IAudioService audioService, ILogger<AudioController> logger)
        {
            _audioService = audioService;
            _logger = logger;
        }

        /// <summary>
        /// Gets a list of all audio output devices (speakers, headphones, etc.)
        /// </summary>
        [HttpGet("devices", Name = "GetAudioDevices")]
        public IActionResult GetAudioDevices()
        {
            try
            {
                var devices = _audioService.GetOutputDevices();
                return Ok(devices);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetAudioDevices: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving audio devices");
            }
        }

        /// <summary>
        /// Gets information about the current default audio device
        /// </summary>
        [HttpGet("default", Name = "GetDefaultAudioDevice")]
        public IActionResult GetDefaultAudioDevice()
        {
            try
            {
                var device = _audioService.GetDefaultDevice();
                if (device == null)
                {
                    return NotFound("No default audio device found");
                }
                return Ok(device);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetDefaultAudioDevice: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving default audio device");
            }
        }

        /// <summary>
        /// Sets the default audio device
        /// </summary>
        /// <param name="request">Request with device ID</param>
        [HttpPost("default", Name = "SetDefaultAudioDevice")]
        public IActionResult SetDefaultAudioDevice([FromBody] SetDefaultDeviceRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.DeviceId))
                {
                    return BadRequest("DeviceId is required");
                }

                var success = _audioService.SetDefaultDevice(request.DeviceId);
                if (success)
                {
                    var device = _audioService.GetDefaultDevice();
                    return Ok(new
                    {
                        success = true,
                        message = $"Default audio device changed to: {device?.Name}",
                        device
                    });
                }
                else
                {
                    return BadRequest("Failed to set default audio device");
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in SetDefaultAudioDevice: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error setting default audio device");
            }
        }

        /// <summary>
        /// Gets the current volume level
        /// </summary>
        [HttpGet("volume", Name = "GetVolume")]
        public IActionResult GetVolume()
        {
            try
            {
                var volumeInfo = _audioService.GetVolume();
                if (volumeInfo == null)
                {
                    return NotFound("No default audio device found");
                }
                return Ok(volumeInfo);
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in GetVolume: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error retrieving volume");
            }
        }

        /// <summary>
        /// Sets the volume level (0-100)
        /// </summary>
        [HttpPost("volume", Name = "SetVolume")]
        public IActionResult SetVolume([FromBody] SetVolumeRequest request)
        {
            try
            {
                if (request.Volume < 0 || request.Volume > 100)
                {
                    return BadRequest("Volume must be between 0 and 100");
                }

                var success = _audioService.SetVolume(request.Volume);
                if (success)
                {
                    var volumeInfo = _audioService.GetVolume();
                    return Ok(volumeInfo);
                }
                else
                {
                    return BadRequest("Failed to set volume");
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in SetVolume: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error setting volume");
            }
        }

        /// <summary>
        /// Sets the mute state
        /// </summary>
        [HttpPost("mute", Name = "SetMute")]
        public IActionResult SetMute([FromBody] SetMuteRequest request)
        {
            try
            {
                bool success;
                if (request.Toggle)
                {
                    success = _audioService.ToggleMute();
                }
                else
                {
                    success = _audioService.SetMute(request.Mute);
                }

                if (success)
                {
                    var volumeInfo = _audioService.GetVolume();
                    return Ok(volumeInfo);
                }
                else
                {
                    return BadRequest("Failed to set mute");
                }
            }
            catch (Exception ex)
            {
                _logger.LogError($"Error in SetMute: {ex.Message}");
                return StatusCode(StatusCodes.Status500InternalServerError, "Error setting mute");
            }
        }
    }
}
