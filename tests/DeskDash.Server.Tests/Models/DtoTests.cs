using DeskDash.Core.Models;
using DeskDash.Server.Models;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Models
{
    public class DtoTests
    {
        #region SystemStatusDto Tests

        [Fact]
        public void SystemStatusDto_DefaultValues_AreZero()
        {
            // Arrange & Act
            var dto = new SystemStatusDto();

            // Assert
            dto.CpuUsage.Should().Be(0f);
            dto.RamUsage.Should().Be(0f);
            dto.CpuTemperature.Should().Be(0f);
            dto.GpuUsage.Should().Be(0f);
            dto.GpuTemperature.Should().Be(0f);
            dto.Timestamp.Should().Be(default);
        }

        [Fact]
        public void SystemStatusDto_CanSetAllProperties()
        {
            // Arrange
            var timestamp = DateTime.UtcNow;

            // Act
            var dto = new SystemStatusDto
            {
                CpuUsage = 50.5f,
                RamUsage = 60.5f,
                CpuTemperature = 70.5f,
                GpuUsage = 80.5f,
                GpuTemperature = 90.5f,
                Timestamp = timestamp
            };

            // Assert
            dto.CpuUsage.Should().Be(50.5f);
            dto.RamUsage.Should().Be(60.5f);
            dto.CpuTemperature.Should().Be(70.5f);
            dto.GpuUsage.Should().Be(80.5f);
            dto.GpuTemperature.Should().Be(90.5f);
            dto.Timestamp.Should().Be(timestamp);
        }

        #endregion

        #region AudioDeviceDto Tests

        [Fact]
        public void AudioDeviceDto_DefaultValues_AreEmpty()
        {
            // Arrange & Act
            var dto = new AudioDeviceDto();

            // Assert
            dto.Id.Should().BeEmpty();
            dto.Name.Should().BeEmpty();
            dto.IsDefault.Should().BeFalse();
            dto.State.Should().BeEmpty();
        }

        [Fact]
        public void AudioDeviceDto_CanSetAllProperties()
        {
            // Act
            var dto = new AudioDeviceDto
            {
                Id = "device-123",
                Name = "Speakers (Realtek)",
                IsDefault = true,
                State = "Active"
            };

            // Assert
            dto.Id.Should().Be("device-123");
            dto.Name.Should().Be("Speakers (Realtek)");
            dto.IsDefault.Should().BeTrue();
            dto.State.Should().Be("Active");
        }

        #endregion

        #region AudioDevicesListDto Tests

        [Fact]
        public void AudioDevicesListDto_DefaultValues_AreInitialized()
        {
            // Arrange & Act
            var dto = new AudioDevicesListDto();

            // Assert
            dto.Devices.Should().NotBeNull();
            dto.Devices.Should().BeEmpty();
            dto.DefaultDeviceId.Should().BeNull();
        }

        [Fact]
        public void AudioDevicesListDto_CanAddDevices()
        {
            // Arrange
            var dto = new AudioDevicesListDto
            {
                DefaultDeviceId = "device-1",
                Timestamp = DateTime.UtcNow
            };

            // Act
            dto.Devices.Add(new AudioDeviceDto { Id = "device-1", Name = "Speakers" });
            dto.Devices.Add(new AudioDeviceDto { Id = "device-2", Name = "Headphones" });

            // Assert
            dto.Devices.Should().HaveCount(2);
            dto.Devices[0].Name.Should().Be("Speakers");
            dto.Devices[1].Name.Should().Be("Headphones");
        }

        #endregion

        #region VolumeInfoDto Tests

        [Fact]
        public void VolumeInfoDto_DefaultValues()
        {
            // Arrange & Act
            var dto = new VolumeInfoDto();

            // Assert
            dto.Volume.Should().Be(0);
            dto.IsMuted.Should().BeFalse();
            dto.DeviceName.Should().BeEmpty();
        }

        [Fact]
        public void VolumeInfoDto_CanSetAllProperties()
        {
            // Arrange
            var timestamp = DateTime.UtcNow;

            // Act
            var dto = new VolumeInfoDto
            {
                Volume = 75,
                IsMuted = true,
                DeviceName = "Speakers",
                Timestamp = timestamp
            };

            // Assert
            dto.Volume.Should().Be(75);
            dto.IsMuted.Should().BeTrue();
            dto.DeviceName.Should().Be("Speakers");
            dto.Timestamp.Should().Be(timestamp);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(50)]
        [InlineData(100)]
        public void VolumeInfoDto_AcceptsValidVolumeRange(int volume)
        {
            // Act
            var dto = new VolumeInfoDto { Volume = volume };

            // Assert
            dto.Volume.Should().Be(volume);
        }

        #endregion

        #region SetDefaultDeviceRequest Tests

        [Fact]
        public void SetDefaultDeviceRequest_DefaultValue_IsEmpty()
        {
            // Arrange & Act
            var dto = new SetDefaultDeviceRequest();

            // Assert
            dto.DeviceId.Should().BeEmpty();
        }

        [Fact]
        public void SetDefaultDeviceRequest_CanSetDeviceId()
        {
            // Act
            var dto = new SetDefaultDeviceRequest { DeviceId = "device-123" };

            // Assert
            dto.DeviceId.Should().Be("device-123");
        }

        #endregion

        #region SetVolumeRequest Tests

        [Fact]
        public void SetVolumeRequest_DefaultValue_IsZero()
        {
            // Arrange & Act
            var dto = new SetVolumeRequest();

            // Assert
            dto.Volume.Should().Be(0);
        }

        [Theory]
        [InlineData(0)]
        [InlineData(50)]
        [InlineData(100)]
        public void SetVolumeRequest_CanSetVolume(int volume)
        {
            // Act
            var dto = new SetVolumeRequest { Volume = volume };

            // Assert
            dto.Volume.Should().Be(volume);
        }

        #endregion

        #region SetMuteRequest Tests

        [Fact]
        public void SetMuteRequest_DefaultValues()
        {
            // Arrange & Act
            var dto = new SetMuteRequest();

            // Assert
            dto.Mute.Should().BeFalse();
            dto.Toggle.Should().BeFalse();
        }

        [Fact]
        public void SetMuteRequest_CanSetAllProperties()
        {
            // Act
            var dto = new SetMuteRequest { Mute = true, Toggle = true };

            // Assert
            dto.Mute.Should().BeTrue();
            dto.Toggle.Should().BeTrue();
        }

        #endregion
    }
}
