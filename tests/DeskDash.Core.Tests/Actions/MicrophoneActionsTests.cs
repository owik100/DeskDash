using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>The four microphone actions, run through the dispatcher on the fake microphone.</summary>
    public class MicrophoneActionsTests
    {
        private readonly FakeMicrophoneController _mic = new();
        private readonly ActionDispatcher _dispatcher;

        public MicrophoneActionsTests()
        {
            _dispatcher = new ActionDispatcher(
                [new MicSetVolumeAction(_mic), new MicSetMuteAction(_mic), new MicToggleMuteAction(_mic), new MicSetDefaultDeviceAction(_mic)],
                new FakePlatformCapabilities());
        }

        private Task<ActionOutcome> Run(string action, string? args = null) =>
            _dispatcher.ExecuteAsync(action, args is null ? null : JsonDocument.Parse(args).RootElement, TestContext.Current.CancellationToken).AsTask();

        [Fact]
        public void AllFourAreRegistered_UnderTheMicrophoneFeature()
        {
            _dispatcher.Actions.Select(a => a.Id).Should().Equal(
                "mic.setDefaultDevice", "mic.setMute", "mic.setVolume", "mic.toggleMute");
            _dispatcher.Actions.Should().OnlyContain(a => a.Feature == PlatformFeature.Microphone);
        }

        [Theory]
        [InlineData("30", 30)]
        [InlineData("100", 100)]
        [InlineData("30.5", 31)]
        public async Task SetVolume(string value, int expected)
        {
            (await Run("mic.setVolume", $$"""{ "value": {{value}} }""")).Ok.Should().BeTrue();

            _mic.GetVolume()!.Level.Should().Be(expected);
        }

        [Fact]
        public async Task SetVolume_OutOfRange_LeavesVolumeAlone()
        {
            (await Run("mic.setVolume", """{ "value": -1 }""")).Code.Should().Be(ActionErrorCode.InvalidArguments);

            _mic.GetVolume()!.Level.Should().Be(70);
        }

        [Fact]
        public async Task SetMute_AndToggleMute()
        {
            (await Run("mic.setMute", """{ "value": true }""")).Ok.Should().BeTrue();
            _mic.GetVolume()!.IsMuted.Should().BeTrue();

            (await Run("mic.toggleMute")).Ok.Should().BeTrue();
            _mic.GetVolume()!.IsMuted.Should().BeFalse();
        }

        [Fact]
        public async Task SetDefaultDevice()
        {
            (await Run("mic.setDefaultDevice", """{ "value": "fake-headset" }""")).Ok.Should().BeTrue();

            _mic.GetDefaultInputDevice()!.Id.Should().Be("fake-headset");
        }

        [Fact]
        public async Task SetDefaultDevice_UnknownId_Fails()
        {
            var outcome = await Run("mic.setDefaultDevice", """{ "value": "nope" }""");

            outcome.Should().Be(ActionOutcome.Fail(ActionErrorCode.Failed, "Microphone not found: nope"));
            _mic.GetDefaultInputDevice()!.Id.Should().Be("fake-mic");
        }

        [Theory]
        [InlineData("mic.setVolume", """{ "value": 30 }""")]
        [InlineData("mic.setMute", """{ "value": true }""")]
        [InlineData("mic.toggleMute", null)]
        public async Task WithoutMicrophone_FailWithAMessage(string action, string? args)
        {
            _mic.RemoveDefaultDevice();

            var outcome = await Run(action, args);

            outcome.Should().Be(ActionOutcome.Fail(ActionErrorCode.Failed, "No microphone"));
        }
    }
}
