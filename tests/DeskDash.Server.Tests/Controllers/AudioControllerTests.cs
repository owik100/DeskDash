using DeskDash.Core.Platform;
using DeskDash.Server.Controllers;
using DeskDash.Server.Models;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace DeskDash.Server.Tests.Controllers
{
    public class AudioControllerTests
    {
        private static readonly AudioDevice Speakers = new("device1", "Speakers", IsDefault: true);
        private static readonly AudioDevice Headphones = new("device2", "Headphones", IsDefault: false);
        private static readonly AudioVolume Volume50 = new(50, IsMuted: false, "device1", "Speakers");

        private readonly Mock<IAudioController> _audio = new();
        private readonly AudioController _controller;

        public AudioControllerTests()
        {
            _controller = new AudioController(_audio.Object, NullLogger<AudioController>.Instance);
        }

        [Fact]
        public void GetAudioDevices_ReturnsDevicesAndDefaultId()
        {
            _audio.Setup(x => x.GetOutputDevices()).Returns([Speakers, Headphones]);

            var list = Ok<AudioDevicesListDto>(_controller.GetAudioDevices());

            list.Devices.Should().HaveCount(2);
            list.Devices[0].Should().BeEquivalentTo(new AudioDeviceDto { Id = "device1", Name = "Speakers", IsDefault = true, State = "Active" });
            list.DefaultDeviceId.Should().Be("device1");
        }

        [Fact]
        public void GetAudioDevices_WhenControllerThrows_Returns500()
        {
            _audio.Setup(x => x.GetOutputDevices()).Throws(new InvalidOperationException("Audio error"));

            Status(_controller.GetAudioDevices()).Should().Be(StatusCodes.Status500InternalServerError);
        }

        [Fact]
        public void GetDefaultAudioDevice_ReturnsDevice()
        {
            _audio.Setup(x => x.GetDefaultOutputDevice()).Returns(Speakers);

            Ok<AudioDeviceDto>(_controller.GetDefaultAudioDevice()).Name.Should().Be("Speakers");
        }

        [Fact]
        public void GetDefaultAudioDevice_WhenNoDevice_ReturnsNotFound()
        {
            _audio.Setup(x => x.GetDefaultOutputDevice()).Returns((AudioDevice?)null);

            _controller.GetDefaultAudioDevice().Should().BeOfType<NotFoundObjectResult>();
        }

        [Fact]
        public void SetDefaultAudioDevice_SwitchesDevice()
        {
            _audio.Setup(x => x.GetDefaultOutputDevice()).Returns(Speakers);

            var result = _controller.SetDefaultAudioDevice(new SetDefaultDeviceRequest { DeviceId = "device1" });

            result.Should().BeOfType<OkObjectResult>();
            _audio.Verify(x => x.SetDefaultOutputDevice("device1"), Times.Once);
        }

        [Theory]
        [InlineData("")]
        [InlineData("   ")]
        public void SetDefaultAudioDevice_WithoutDeviceId_ReturnsBadRequest(string deviceId)
        {
            var result = _controller.SetDefaultAudioDevice(new SetDefaultDeviceRequest { DeviceId = deviceId });

            result.Should().BeOfType<BadRequestObjectResult>();
            _audio.Verify(x => x.SetDefaultOutputDevice(It.IsAny<string>()), Times.Never);
        }

        [Fact]
        public void SetDefaultAudioDevice_WhenDeviceUnknown_ReturnsBadRequestWithMessage()
        {
            _audio.Setup(x => x.SetDefaultOutputDevice("nope")).Throws(new PlatformException("Audio device not found: nope"));

            var result = _controller.SetDefaultAudioDevice(new SetDefaultDeviceRequest { DeviceId = "nope" });

            result.Should().BeOfType<BadRequestObjectResult>()
                .Which.Value.Should().Be("Audio device not found: nope");
        }

        [Fact]
        public void GetVolume_ReturnsVolume()
        {
            _audio.Setup(x => x.GetVolume()).Returns(Volume50);

            var volume = Ok<VolumeInfoDto>(_controller.GetVolume());

            volume.Volume.Should().Be(50);
            volume.IsMuted.Should().BeFalse();
            volume.DeviceName.Should().Be("Speakers");
        }

        [Fact]
        public void GetVolume_WhenNoDevice_ReturnsNotFound()
        {
            _audio.Setup(x => x.GetVolume()).Returns((AudioVolume?)null);

            _controller.GetVolume().Should().BeOfType<NotFoundObjectResult>();
        }

        [Theory]
        [InlineData(0)]
        [InlineData(50)]
        [InlineData(100)]
        public void SetVolume_WithValidLevel_SetsAndReturnsVolume(int level)
        {
            _audio.Setup(x => x.GetVolume()).Returns(Volume50 with { Level = level });

            var volume = Ok<VolumeInfoDto>(_controller.SetVolume(new SetVolumeRequest { Volume = level }));

            volume.Volume.Should().Be(level);
            _audio.Verify(x => x.SetVolume(level), Times.Once);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(101)]
        public void SetVolume_WithInvalidLevel_ReturnsBadRequest(int level)
        {
            _controller.SetVolume(new SetVolumeRequest { Volume = level }).Should().BeOfType<BadRequestObjectResult>();
            _audio.Verify(x => x.SetVolume(It.IsAny<int>()), Times.Never);
        }

        [Fact]
        public void SetVolume_WhenNoDevice_ReturnsBadRequest()
        {
            _audio.Setup(x => x.SetVolume(30)).Throws(new PlatformException("No default audio output device"));

            _controller.SetVolume(new SetVolumeRequest { Volume = 30 }).Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public void SetMute_SetsRequestedState()
        {
            _audio.Setup(x => x.GetVolume()).Returns(Volume50 with { IsMuted = true });

            var volume = Ok<VolumeInfoDto>(_controller.SetMute(new SetMuteRequest { Mute = true }));

            volume.IsMuted.Should().BeTrue();
            _audio.Verify(x => x.SetMute(true), Times.Once);
        }

        [Theory]
        [InlineData(false, true)]
        [InlineData(true, false)]
        public void SetMute_WithToggle_InvertsCurrentState(bool current, bool expected)
        {
            _audio.Setup(x => x.GetVolume()).Returns(Volume50 with { IsMuted = current });

            _controller.SetMute(new SetMuteRequest { Toggle = true });

            _audio.Verify(x => x.SetMute(expected), Times.Once);
        }

        [Fact]
        public void SetMute_WithToggle_WhenNoDevice_ReturnsBadRequest()
        {
            _audio.Setup(x => x.GetVolume()).Returns((AudioVolume?)null);

            _controller.SetMute(new SetMuteRequest { Toggle = true }).Should().BeOfType<BadRequestObjectResult>();
            _audio.Verify(x => x.SetMute(It.IsAny<bool>()), Times.Never);
        }

        private static T Ok<T>(IActionResult result) =>
            result.Should().BeOfType<OkObjectResult>().Subject.Value.Should().BeOfType<T>().Subject;

        private static int? Status(IActionResult result) =>
            result.Should().BeOfType<ObjectResult>().Subject.StatusCode;
    }
}
