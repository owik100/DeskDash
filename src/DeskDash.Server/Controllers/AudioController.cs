using DeskDash.Core.Platform;
using DeskDash.Server.Models;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Controllers
{
    /// <summary>
    /// Old audio endpoints. Replaced by /api/data and /api/actions in phase 2.
    /// </summary>
    [ApiController]
    [Route("[controller]")]
    public class AudioController : ControllerBase
    {
        private readonly IAudioController _audio;
        private readonly ILogger<AudioController> _logger;

        public AudioController(IAudioController audio, ILogger<AudioController> logger)
        {
            _audio = audio;
            _logger = logger;
        }

        /// <summary>
        /// Gets a list of all audio output devices (speakers, headphones, etc.)
        /// </summary>
        [HttpGet("devices", Name = "GetAudioDevices")]
        public IActionResult GetAudioDevices() => Run(nameof(GetAudioDevices), () =>
            Ok(AudioDevicesListDto.From(_audio.GetOutputDevices(), DateTime.UtcNow)));

        /// <summary>
        /// Gets information about the current default audio device
        /// </summary>
        [HttpGet("default", Name = "GetDefaultAudioDevice")]
        public IActionResult GetDefaultAudioDevice() => Run(nameof(GetDefaultAudioDevice), () =>
        {
            var device = _audio.GetDefaultOutputDevice();
            return device is null ? NotFound("No default audio device found") : Ok(AudioDeviceDto.From(device));
        });

        /// <summary>
        /// Sets the default audio device
        /// </summary>
        [HttpPost("default", Name = "SetDefaultAudioDevice")]
        public IActionResult SetDefaultAudioDevice([FromBody] SetDefaultDeviceRequest request) => Run(nameof(SetDefaultAudioDevice), () =>
        {
            if (string.IsNullOrWhiteSpace(request.DeviceId))
            {
                return BadRequest("DeviceId is required");
            }

            _audio.SetDefaultOutputDevice(request.DeviceId);
            var device = _audio.GetDefaultOutputDevice();
            return Ok(new
            {
                success = true,
                message = $"Default audio device changed to: {device?.Name}",
                device = device is null ? null : AudioDeviceDto.From(device),
            });
        });

        /// <summary>
        /// Gets the current volume level
        /// </summary>
        [HttpGet("volume", Name = "GetVolume")]
        public IActionResult GetVolume() => Run(nameof(GetVolume), () =>
        {
            var volume = _audio.GetVolume();
            return volume is null ? NotFound("No default audio device found") : Ok(VolumeInfoDto.From(volume, DateTime.UtcNow));
        });

        /// <summary>
        /// Sets the volume level (0-100)
        /// </summary>
        [HttpPost("volume", Name = "SetVolume")]
        public IActionResult SetVolume([FromBody] SetVolumeRequest request) => Run(nameof(SetVolume), () =>
        {
            if (request.Volume is < 0 or > 100)
            {
                return BadRequest("Volume must be between 0 and 100");
            }

            _audio.SetVolume(request.Volume);
            return CurrentVolume();
        });

        /// <summary>
        /// Sets or toggles the mute state
        /// </summary>
        [HttpPost("mute", Name = "SetMute")]
        public IActionResult SetMute([FromBody] SetMuteRequest request) => Run(nameof(SetMute), () =>
        {
            var muted = request.Mute;
            if (request.Toggle)
            {
                var current = _audio.GetVolume() ?? throw new PlatformException("No default audio output device");
                muted = !current.IsMuted;
            }

            _audio.SetMute(muted);
            return CurrentVolume();
        });

        private IActionResult CurrentVolume()
        {
            var volume = _audio.GetVolume();
            return volume is null ? NotFound("No default audio device found") : Ok(VolumeInfoDto.From(volume, DateTime.UtcNow));
        }

        /// <summary>
        /// Expected platform failures become 400 with their message; anything else is logged and becomes 500.
        /// </summary>
        private IActionResult Run(string operation, Func<IActionResult> action)
        {
            try
            {
                return action();
            }
            catch (PlatformException ex)
            {
                _logger.LogWarning("{Operation} failed: {Message}", operation, ex.Message);
                return BadRequest(ex.Message);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "{Operation} failed", operation);
                return StatusCode(StatusCodes.Status500InternalServerError, $"Error in {operation}");
            }
        }
    }
}
