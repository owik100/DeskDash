using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Audio;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using NAudio.CoreAudioApi;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Audio
{
    /// <summary>
    /// Real microphones. The tests never change what the user's apps hear: they only read, or set the volume and mute
    /// already set; the default device is never set, as that would also move the communications role.
    /// </summary>
    [Trait("Category", "Hardware")]
    public sealed class WindowsMicrophoneControllerHardwareTests : IDisposable
    {
        private readonly WindowsMicrophoneController _mic = new(NullLogger<WindowsMicrophoneController>.Instance);
        private readonly WindowsAudioController _output = new(NullLogger<WindowsAudioController>.Instance);

        public void Dispose()
        {
            _mic.Dispose();
            _output.Dispose();
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Devices_HaveAtMostOneDefault_MatchingGetDefault_AndNoneIsAnOutput()
        {
            var devices = _mic.GetInputDevices();
            var @default = _mic.GetDefaultInputDevice();

            devices.Should().OnlyHaveUniqueItems(d => d.Id);
            devices.Count(d => d.IsDefault).Should().BeLessThanOrEqualTo(1);
            if (@default is not null)
            {
                devices.Should().ContainSingle(d => d.IsDefault).Which.Id.Should().Be(@default.Id);
            }

            devices.Select(d => d.Id).Should().NotIntersectWith(_output.GetOutputDevices().Select(d => d.Id));
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void SettingCurrentVolumeAndMute_LeavesStateUnchanged()
        {
            var before = RequireVolume();
            // With another microphone for calls the volume and mute would go to it too, changing it.
            Assert.SkipWhen(CallsMicrophoneIsAnother(), "The default microphone for calls is another device on this machine");

            before.Level.Should().BeInRange(0, 100);
            before.DeviceId.Should().Be(_mic.GetDefaultInputDevice()!.Id);
            _mic.SetVolume(before.Level);
            _mic.SetMute(before.IsMuted);

            _mic.GetVolume().Should().Be(before);
        }

        [Theory(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        [InlineData("bogus-id")]
        [InlineData("{0.0.0.00000000}.{00000000-0000-0000-0000-000000000000}")]
        public void SetDefaultInputDevice_UnknownId_ThrowsPlatformException(string deviceId)
        {
            var act = () => _mic.SetDefaultInputDevice(deviceId);

            act.Should().Throw<PlatformException>().WithMessage("Microphone not found*");
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void SetDefaultInputDevice_AnOutput_ThrowsBeforeSettingIt()
        {
            var output = _output.GetDefaultOutputDevice();
            Assert.SkipWhen(output is null, "No audio output device on this machine");

            var act = () => _mic.SetDefaultInputDevice(output!.Id);

            act.Should().Throw<PlatformException>().WithMessage("Not an active microphone*");
        }

        private static bool CallsMicrophoneIsAnother()
        {
            using var enumerator = new MMDeviceEnumerator();
            if (!enumerator.TryGetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia, out var main))
            {
                return false;
            }

            using (main)
            {
                if (!enumerator.TryGetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications, out var calls))
                {
                    return false;
                }

                using (calls)
                {
                    return calls.ID != main.ID;
                }
            }
        }

        private AudioVolume RequireVolume()
        {
            var volume = _mic.GetVolume();
            Assert.SkipWhen(volume is null, "No microphone on this machine");
            return volume!;
        }
    }
}
