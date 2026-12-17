using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>The three media actions, run through the dispatcher on the fake player.</summary>
    public class MediaActionsTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly FakeMediaController _media;
        private readonly ActionDispatcher _dispatcher;

        public MediaActionsTests()
        {
            _media = new FakeMediaController(_time);
            _dispatcher = new ActionDispatcher(
                [new MediaPlayPauseAction(_media), new MediaNextAction(_media), new MediaPreviousAction(_media)],
                new FakePlatformCapabilities());
        }

        private Task<ActionOutcome> Run(string action) =>
            _dispatcher.ExecuteAsync(action, null, TestContext.Current.CancellationToken).AsTask();

        private string Title => _media.GetCurrentSession()!.Title;

        [Fact]
        public void AllThreeAreRegistered_WithoutValue_UnderTheMediaFeature()
        {
            _dispatcher.Actions.Select(a => a.Id).Should().Equal("media.next", "media.playPause", "media.prev");
            _dispatcher.Actions.Should().OnlyContain(a => a.Feature == PlatformFeature.Media && a.Value == null);
        }

        [Fact]
        public async Task PlayPause_Flips()
        {
            (await Run("media.playPause")).Ok.Should().BeTrue();
            _media.GetCurrentSession()!.IsPlaying.Should().BeFalse();

            (await Run("media.playPause")).Ok.Should().BeTrue();
            _media.GetCurrentSession()!.IsPlaying.Should().BeTrue();
        }

        [Fact]
        public async Task Next_ThenPrev_ComesBack()
        {
            (await Run("media.next")).Ok.Should().BeTrue();
            Title.Should().Be("Glass Orchard");

            (await Run("media.prev")).Ok.Should().BeTrue();
            Title.Should().Be("Paper Lanterns");
        }

        [Fact]
        public async Task Prev_AfterAWhile_GoesBackToTheStart()
        {
            _time.Advance(TimeSpan.FromSeconds(40));

            (await Run("media.prev")).Ok.Should().BeTrue();

            Title.Should().Be("Paper Lanterns");
            _media.GetCurrentSession()!.Position.Should().Be(TimeSpan.Zero);
        }

        [Theory]
        [InlineData("media.playPause")]
        [InlineData("media.next")]
        [InlineData("media.prev")]
        public async Task NothingPlaying_Fails(string action)
        {
            _media.Stop();

            var outcome = await Run(action);

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("Nothing is playing");
        }
    }
}
