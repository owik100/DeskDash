using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>The media actions, run through the dispatcher on the fake player.</summary>
    public class MediaActionsTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly FakeMediaController _media;
        private readonly ActionDispatcher _dispatcher;

        public MediaActionsTests()
        {
            _media = new FakeMediaController(_time);
            _dispatcher = new ActionDispatcher(
                [new MediaPlayPauseAction(_media), new MediaNextAction(_media), new MediaPreviousAction(_media), new MediaSeekAction(_media)],
                new FakePlatformCapabilities());
        }

        private Task<ActionOutcome> Run(string action, JsonElement? value = null) =>
            _dispatcher.ExecuteAsync(action, value, TestContext.Current.CancellationToken).AsTask();

        private static JsonElement Seconds(double seconds) => JsonSerializer.SerializeToElement(new { value = seconds });

        private string Title => _media.GetCurrentSession()!.Title;

        [Fact]
        public void AllAreRegistered_UnderTheMediaFeature_OnlySeekWithAValue()
        {
            _dispatcher.Actions.Select(a => a.Id).Should().Equal("media.next", "media.playPause", "media.prev", "media.seek");
            _dispatcher.Actions.Should().OnlyContain(a => a.Feature == PlatformFeature.Media);
            _dispatcher.Actions.Where(a => a.Id != "media.seek").Should().OnlyContain(a => a.Value == null);
            _dispatcher.Actions.Single(a => a.Id == "media.seek").Value.Should().Be(new ActionValue(DataValueType.Number, 0));
        }

        [Fact]
        public async Task Seek_GoesToThePlace_AndKeepsPlaying()
        {
            (await Run("media.seek", Seconds(95.6))).Ok.Should().BeTrue();

            var session = _media.GetCurrentSession()!;
            session.Position.Should().Be(TimeSpan.FromSeconds(95.6));
            session.IsPlaying.Should().BeTrue();
            _time.Advance(TimeSpan.FromSeconds(2));
            _media.GetCurrentSession()!.Position.Should().Be(TimeSpan.FromSeconds(97.6));
        }

        [Fact]
        public async Task Seek_PastTheEnd_GoesToTheEnd()
        {
            _media.PlayPause();

            (await Run("media.seek", Seconds(5000))).Ok.Should().BeTrue();

            _media.GetCurrentSession()!.Position.Should().Be(TimeSpan.FromSeconds(214));
        }

        [Fact]
        public async Task Seek_Negative_IsRefused()
        {
            (await Run("media.seek", Seconds(-1))).Code.Should().Be(ActionErrorCode.InvalidArguments);
        }

        [Fact]
        public async Task Seek_InATrackWithoutALength_Fails()
        {
            _media.Next();
            _media.Next();

            var outcome = await Run("media.seek", Seconds(10));

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("Edge does not offer moving in the track");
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
        [InlineData("media.seek")]
        public async Task NothingPlaying_Fails(string action)
        {
            _media.Stop();

            var outcome = await Run(action, action == "media.seek" ? Seconds(10) : null);

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("Nothing is playing");
        }
    }
}
