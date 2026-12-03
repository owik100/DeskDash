using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>The four audio actions, run through the dispatcher on the fake audio controller.</summary>
    public class AudioActionsTests
    {
        private readonly FakeAudioController _audio = new();
        private readonly ActionDispatcher _dispatcher;

        public AudioActionsTests()
        {
            _dispatcher = new ActionDispatcher(
                [new SetVolumeAction(_audio), new SetMuteAction(_audio), new ToggleMuteAction(_audio), new SetDefaultDeviceAction(_audio)],
                new FakePlatformCapabilities());
        }

        private Task<ActionOutcome> Run(string action, string? args = null) =>
            _dispatcher.ExecuteAsync(action, args is null ? null : JsonDocument.Parse(args).RootElement, TestContext.Current.CancellationToken).AsTask();

        [Fact]
        public void AllFourAreRegistered()
        {
            _dispatcher.Actions.Select(a => a.Id).Should().Equal(
                "audio.setDefaultDevice", "audio.setMute", "audio.setVolume", "audio.toggleMute");
        }

        [Theory]
        [InlineData("30", 30)]
        [InlineData("0", 0)]
        [InlineData("100", 100)]
        [InlineData("30.5", 31)]
        [InlineData("30.4", 30)]
        public async Task SetVolume(string value, int expected)
        {
            (await Run("audio.setVolume", $$"""{ "value": {{value}} }""")).Ok.Should().BeTrue();

            _audio.GetVolume()!.Level.Should().Be(expected);
        }

        [Fact]
        public async Task SetVolume_OutOfRange_LeavesVolumeAlone()
        {
            (await Run("audio.setVolume", """{ "value": 101 }""")).Code.Should().Be(ActionErrorCode.InvalidArguments);

            _audio.GetVolume()!.Level.Should().Be(40);
        }

        [Fact]
        public async Task SetMute()
        {
            (await Run("audio.setMute", """{ "value": true }""")).Ok.Should().BeTrue();
            _audio.GetVolume()!.IsMuted.Should().BeTrue();

            (await Run("audio.setMute", """{ "value": false }""")).Ok.Should().BeTrue();
            _audio.GetVolume()!.IsMuted.Should().BeFalse();
        }

        [Fact]
        public async Task ToggleMute_FlipsTwice()
        {
            await Run("audio.toggleMute");
            _audio.GetVolume()!.IsMuted.Should().BeTrue();

            await Run("audio.toggleMute", "{}");
            _audio.GetVolume()!.IsMuted.Should().BeFalse();
        }

        [Fact]
        public async Task SetDefaultDevice()
        {
            (await Run("audio.setDefaultDevice", """{ "value": "fake-hdmi" }""")).Ok.Should().BeTrue();

            _audio.GetDefaultOutputDevice()!.Id.Should().Be("fake-hdmi");
        }

        [Fact]
        public async Task SetDefaultDevice_UnknownId_Fails()
        {
            var outcome = await Run("audio.setDefaultDevice", """{ "value": "nope" }""");

            outcome.Should().Be(ActionOutcome.Fail(ActionErrorCode.Failed, "Audio device not found: nope"));
            _audio.GetDefaultOutputDevice()!.Id.Should().Be("fake-speakers");
        }

        [Theory]
        [InlineData("audio.setVolume", """{ "value": 30 }""")]
        [InlineData("audio.setMute", """{ "value": true }""")]
        [InlineData("audio.toggleMute", null)]
        public async Task WithoutDefaultDevice_FailWithAMessage(string action, string? args)
        {
            _audio.RemoveDefaultDevice();

            var outcome = await Run(action, args);

            outcome.Should().Be(ActionOutcome.Fail(ActionErrorCode.Failed, "No default audio output device"));
        }
    }
}
