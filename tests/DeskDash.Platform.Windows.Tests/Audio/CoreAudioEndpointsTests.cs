using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Audio;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Audio
{
    /// <summary>
    /// A microphone has two defaults in Windows: the "Default Device" and the "Default Communication Device" call apps
    /// often use. Mute and volume go to both, and it shows muted only when both are, so a call is never live behind Muted.
    /// </summary>
    public class CoreAudioEndpointsTests
    {
        [Fact]
        public void Targets_AreTheDefaultAndTheOneForCalls_EachOnce()
        {
            CoreAudioEndpoints.Targets("desk", "headset").Should().Equal("desk", "headset");
            CoreAudioEndpoints.Targets("desk", "desk").Should().Equal("desk");
            CoreAudioEndpoints.Targets("desk", null).Should().Equal("desk");
            CoreAudioEndpoints.Targets(null, "headset").Should().Equal("headset");
            CoreAudioEndpoints.Targets(null, null).Should().BeEmpty();
        }

        [Fact]
        public void Joined_IsMutedOnlyWhenTheOneForCallsIsToo_WithTheDefaultsLevelAndName()
        {
            var desk = new AudioVolume(70, true, "desk", "Desk microphone");

            CoreAudioEndpoints.Joined(desk, new AudioVolume(40, false, "headset", "Headset")).Should().Be(desk with { IsMuted = false });
            CoreAudioEndpoints.Joined(desk, new AudioVolume(40, true, "headset", "Headset")).Should().Be(desk);
            CoreAudioEndpoints.Joined(desk, null).Should().Be(desk);
            CoreAudioEndpoints.Joined(desk with { IsMuted = false }, new AudioVolume(40, true, "headset", "Headset"))
                .IsMuted.Should().BeFalse();
        }
    }
}
