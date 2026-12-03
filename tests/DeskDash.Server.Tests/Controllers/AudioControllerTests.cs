using DeskDash.Server.Controllers;
using DeskDash.Core.Models;
using DeskDash.Server.Models;
using DeskDash.Core.Services;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace DeskDash.Server.Tests.Controllers
{
    public class AudioControllerTests
    {
        private readonly Mock<IAudioService> _mockAudioService;
        private readonly Mock<ILogger<AudioController>> _mockLogger;
        private readonly AudioController _controller;

        public AudioControllerTests()
        {
            _mockAudioService = new Mock<IAudioService>();
            _mockLogger = new Mock<ILogger<AudioController>>();
            _controller = new AudioController(_mockAudioService.Object, _mockLogger.Object);
        }

        #region GetAudioDevices Tests

        [Fact]
        public void GetAudioDevices_ReturnsOkResult_WithDevicesList()
        {
            // Arrange
            var devicesList = new AudioDevicesListDto
            {
                Devices = new List<AudioDeviceDto>
                {
                    new() { Id = "device1", Name = "Speakers", IsDefault = true, State = "Active" },
                    new() { Id = "device2", Name = "Headphones", IsDefault = false, State = "Active" }
                },
                DefaultDeviceId = "device1",
                Timestamp = DateTime.UtcNow
            };
            _mockAudioService.Setup(x => x.GetOutputDevices()).Returns(devicesList);

            // Act
            var result = _controller.GetAudioDevices();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualDevices = okResult.Value.Should().BeOfType<AudioDevicesListDto>().Subject;
            actualDevices.Devices.Should().HaveCount(2);
            actualDevices.DefaultDeviceId.Should().Be("device1");
        }

        [Fact]
        public void GetAudioDevices_WhenServiceThrows_Returns500()
        {
            // Arrange
            _mockAudioService.Setup(x => x.GetOutputDevices()).Throws(new Exception("Audio error"));

            // Act
            var result = _controller.GetAudioDevices();

            // Assert
            var statusResult = result.Should().BeOfType<ObjectResult>().Subject;
            statusResult.StatusCode.Should().Be(StatusCodes.Status500InternalServerError);
        }

        #endregion

        #region GetDefaultAudioDevice Tests

        [Fact]
        public void GetDefaultAudioDevice_ReturnsOkResult_WithDevice()
        {
            // Arrange
            var device = new AudioDeviceDto
            {
                Id = "device1",
                Name = "Speakers",
                IsDefault = true,
                State = "Active"
            };
            _mockAudioService.Setup(x => x.GetDefaultDevice()).Returns(device);

            // Act
            var result = _controller.GetDefaultAudioDevice();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualDevice = okResult.Value.Should().BeOfType<AudioDeviceDto>().Subject;
            actualDevice.Name.Should().Be("Speakers");
        }

        [Fact]
        public void GetDefaultAudioDevice_WhenNoDevice_ReturnsNotFound()
        {
            // Arrange
            _mockAudioService.Setup(x => x.GetDefaultDevice()).Returns((AudioDeviceDto?)null);

            // Act
            var result = _controller.GetDefaultAudioDevice();

            // Assert
            result.Should().BeOfType<NotFoundObjectResult>();
        }

        #endregion

        #region SetDefaultAudioDevice Tests

        [Fact]
        public void SetDefaultAudioDevice_WithValidRequest_ReturnsOk()
        {
            // Arrange
            var request = new SetDefaultDeviceRequest { DeviceId = "device1" };
            var device = new AudioDeviceDto { Id = "device1", Name = "Speakers", IsDefault = true };
            _mockAudioService.Setup(x => x.SetDefaultDevice("device1")).Returns(true);
            _mockAudioService.Setup(x => x.GetDefaultDevice()).Returns(device);

            // Act
            var result = _controller.SetDefaultAudioDevice(request);

            // Assert
            result.Should().BeOfType<OkObjectResult>();
        }

        [Fact]
        public void SetDefaultAudioDevice_WithEmptyDeviceId_ReturnsBadRequest()
        {
            // Arrange
            var request = new SetDefaultDeviceRequest { DeviceId = "" };

            // Act
            var result = _controller.SetDefaultAudioDevice(request);

            // Assert
            result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public void SetDefaultAudioDevice_WhenServiceFails_ReturnsBadRequest()
        {
            // Arrange
            var request = new SetDefaultDeviceRequest { DeviceId = "invalid-device" };
            _mockAudioService.Setup(x => x.SetDefaultDevice("invalid-device")).Returns(false);

            // Act
            var result = _controller.SetDefaultAudioDevice(request);

            // Assert
            result.Should().BeOfType<BadRequestObjectResult>();
        }

        #endregion

        #region GetVolume Tests

        [Fact]
        public void GetVolume_ReturnsOkResult_WithVolumeInfo()
        {
            // Arrange
            var volumeInfo = new VolumeInfoDto
            {
                Volume = 75,
                IsMuted = false,
                DeviceName = "Speakers",
                Timestamp = DateTime.UtcNow
            };
            _mockAudioService.Setup(x => x.GetVolume()).Returns(volumeInfo);

            // Act
            var result = _controller.GetVolume();

            // Assert
            var okResult = result.Should().BeOfType<OkObjectResult>().Subject;
            var actualVolume = okResult.Value.Should().BeOfType<VolumeInfoDto>().Subject;
            actualVolume.Volume.Should().Be(75);
            actualVolume.IsMuted.Should().BeFalse();
        }

        [Fact]
        public void GetVolume_WhenNoDevice_ReturnsNotFound()
        {
            // Arrange
            _mockAudioService.Setup(x => x.GetVolume()).Returns((VolumeInfoDto?)null);

            // Act
            var result = _controller.GetVolume();

            // Assert
            result.Should().BeOfType<NotFoundObjectResult>();
        }

        #endregion

        #region SetVolume Tests

        [Theory]
        [InlineData(0)]
        [InlineData(50)]
        [InlineData(100)]
        public void SetVolume_WithValidVolume_ReturnsOk(int volume)
        {
            // Arrange
            var request = new SetVolumeRequest { Volume = volume };
            var volumeInfo = new VolumeInfoDto { Volume = volume, IsMuted = false };
            _mockAudioService.Setup(x => x.SetVolume(volume)).Returns(true);
            _mockAudioService.Setup(x => x.GetVolume()).Returns(volumeInfo);

            // Act
            var result = _controller.SetVolume(request);

            // Assert
            result.Should().BeOfType<OkObjectResult>();
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(101)]
        [InlineData(-100)]
        [InlineData(200)]
        public void SetVolume_WithInvalidVolume_ReturnsBadRequest(int volume)
        {
            // Arrange
            var request = new SetVolumeRequest { Volume = volume };

            // Act
            var result = _controller.SetVolume(request);

            // Assert
            result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public void SetVolume_WhenServiceFails_ReturnsBadRequest()
        {
            // Arrange
            var request = new SetVolumeRequest { Volume = 50 };
            _mockAudioService.Setup(x => x.SetVolume(50)).Returns(false);

            // Act
            var result = _controller.SetVolume(request);

            // Assert
            result.Should().BeOfType<BadRequestObjectResult>();
        }

        #endregion

        #region SetMute Tests

        [Fact]
        public void SetMute_WithMuteTrue_ReturnsOk()
        {
            // Arrange
            var request = new SetMuteRequest { Mute = true, Toggle = false };
            var volumeInfo = new VolumeInfoDto { Volume = 75, IsMuted = true };
            _mockAudioService.Setup(x => x.SetMute(true)).Returns(true);
            _mockAudioService.Setup(x => x.GetVolume()).Returns(volumeInfo);

            // Act
            var result = _controller.SetMute(request);

            // Assert
            result.Should().BeOfType<OkObjectResult>();
        }

        [Fact]
        public void SetMute_WithToggle_CallsToggleMute()
        {
            // Arrange
            var request = new SetMuteRequest { Mute = false, Toggle = true };
            var volumeInfo = new VolumeInfoDto { Volume = 75, IsMuted = true };
            _mockAudioService.Setup(x => x.ToggleMute()).Returns(true);
            _mockAudioService.Setup(x => x.GetVolume()).Returns(volumeInfo);

            // Act
            var result = _controller.SetMute(request);

            // Assert
            result.Should().BeOfType<OkObjectResult>();
            _mockAudioService.Verify(x => x.ToggleMute(), Times.Once);
            _mockAudioService.Verify(x => x.SetMute(It.IsAny<bool>()), Times.Never);
        }

        [Fact]
        public void SetMute_WhenServiceFails_ReturnsBadRequest()
        {
            // Arrange
            var request = new SetMuteRequest { Mute = true, Toggle = false };
            _mockAudioService.Setup(x => x.SetMute(true)).Returns(false);

            // Act
            var result = _controller.SetMute(request);

            // Assert
            result.Should().BeOfType<BadRequestObjectResult>();
        }

        #endregion
    }
}
