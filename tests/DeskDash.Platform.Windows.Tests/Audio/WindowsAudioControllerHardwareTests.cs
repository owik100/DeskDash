using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Audio;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Audio
{
    /// <summary>
    /// Real audio devices. The tests never change what the user hears: they only read, or set a value that is already set.
    /// </summary>
    [Trait("Category", "Hardware")]
    public sealed class WindowsAudioControllerHardwareTests : IDisposable
    {
        private readonly WindowsAudioController _audio = new(NullLogger<WindowsAudioController>.Instance);

        public void Dispose() => _audio.Dispose();

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Devices_HaveAtMostOneDefault_MatchingGetDefault()
        {
            var devices = _audio.GetOutputDevices();
            var @default = _audio.GetDefaultOutputDevice();

            devices.Should().OnlyHaveUniqueItems(d => d.Id);
            devices.Count(d => d.IsDefault).Should().BeLessThanOrEqualTo(1);
            if (@default is not null)
            {
                devices.Should().ContainSingle(d => d.IsDefault).Which.Id.Should().Be(@default.Id);
            }
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Volume_BelongsToDefaultDevice()
        {
            var volume = RequireVolume();

            volume.Level.Should().BeInRange(0, 100);
            volume.DeviceId.Should().Be(_audio.GetDefaultOutputDevice()!.Id);
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void SettingCurrentValues_LeavesStateUnchanged()
        {
            var before = RequireVolume();

            _audio.SetVolume(before.Level);
            _audio.SetMute(before.IsMuted);
            _audio.SetDefaultOutputDevice(before.DeviceId);

            _audio.GetVolume().Should().Be(before);
        }

        [Theory(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        [InlineData("bogus-id")]
        [InlineData("{0.0.0.00000000}.{00000000-0000-0000-0000-000000000000}")]
        public void SetDefaultOutputDevice_UnknownId_ThrowsPlatformException(string deviceId)
        {
            var act = () => _audio.SetDefaultOutputDevice(deviceId);

            act.Should().Throw<PlatformException>().WithMessage("Audio device not found*");
        }

        [Theory(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        [InlineData(-1)]
        [InlineData(101)]
        public void SetVolume_OutOfRange_ThrowsBeforeTouchingDevice(int level)
        {
            var act = () => _audio.SetVolume(level);

            act.Should().Throw<ArgumentOutOfRangeException>();
        }

        private AudioVolume RequireVolume()
        {
            var volume = _audio.GetVolume();
            Assert.SkipWhen(volume is null, "No default audio output device on this machine");
            return volume!;
        }
    }
}
