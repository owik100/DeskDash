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
        private readonly MediaSelection _selection;
        private readonly ActionDispatcher _dispatcher;

        public MediaActionsTests()
        {
            _media = new FakeMediaController(_time);
            _selection = new MediaSelection(_media);
            _dispatcher = new ActionDispatcher(
                [
                    new MediaPlayPauseAction(_media, _selection),
                    new MediaNextAction(_media, _selection),
                    new MediaPreviousAction(_media, _selection),
                    new MediaSeekAction(_media, _selection),
                    new MediaSetSourceAction(_selection),
                    new MediaSetVolumeAction(_media, _selection),
                ],
                new FakePlatformCapabilities());
        }

        private Task<ActionOutcome> Run(string action, JsonElement? value = null) =>
            _dispatcher.ExecuteAsync(action, value, TestContext.Current.CancellationToken).AsTask();

        private static JsonElement Seconds(double seconds) => JsonSerializer.SerializeToElement(new { value = seconds });

        private static JsonElement Value(object value) => JsonSerializer.SerializeToElement(new { value });

        private MediaSession Player => _media.GetSession(FakeMediaController.PlayerId)!;

        private string Title => Player.Title;

        [Fact]
        public void AllAreRegistered_UnderTheMediaFeature_WithTheirValues()
        {
            _dispatcher.Actions.Select(a => a.Id).Should().Equal(
                "media.next", "media.playPause", "media.prev", "media.seek", "media.setSource", "media.setVolume");
            _dispatcher.Actions.Should().OnlyContain(a => a.Feature == PlatformFeature.Media);
            _dispatcher.Actions.Where(a => a.Id is "media.next" or "media.playPause" or "media.prev").Should().OnlyContain(a => a.Value == null);
            _dispatcher.Actions.Single(a => a.Id == "media.seek").Value.Should().Be(new ActionValue(DataValueType.Number, 0));
            _dispatcher.Actions.Single(a => a.Id == "media.setSource").Value.Should().Be(new ActionValue(DataValueType.String));
            _dispatcher.Actions.Single(a => a.Id == "media.setVolume").Value.Should().Be(new ActionValue(DataValueType.Number, 0, 100));
        }

        [Fact]
        public async Task SetSource_TheControlsGoToThatApp_AutoGoesBack()
        {
            (await Run("media.setSource", Value(FakeMediaController.RadioId))).Ok.Should().BeTrue();
            _selection.Chosen.Should().Be(FakeMediaController.RadioId);

            (await Run("media.playPause")).Ok.Should().BeTrue();
            _media.GetSession(FakeMediaController.RadioId)!.IsPlaying.Should().BeTrue();
            Player.IsPlaying.Should().BeTrue("the other app is left as it was");

            (await Run("media.setSource", Value(MediaSelection.Auto))).Ok.Should().BeTrue();
            _selection.Chosen.Should().BeNull();
        }

        [Fact]
        public async Task SetSource_AnAppThatIsNotThere_Fails()
        {
            var outcome = await Run("media.setSource", Value("Nope.exe"));

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("No app plays as Nope.exe now");
        }

        [Fact]
        public async Task SetVolume_SetsTheAppsOwnVolume_OnlyThatApp()
        {
            (await Run("media.setVolume", Value(42.4))).Ok.Should().BeTrue();

            _media.GetAppVolume(FakeMediaController.PlayerId).Should().Be(42);
            _media.GetAppVolume(FakeMediaController.RadioId).Should().Be(100);
        }

        [Fact]
        public async Task SetVolume_OutOfRange_IsRefused()
        {
            (await Run("media.setVolume", Value(101))).Code.Should().Be(ActionErrorCode.InvalidArguments);
        }

        [Fact]
        public async Task Seek_GoesToThePlace_AndKeepsPlaying()
        {
            (await Run("media.seek", Seconds(95.6))).Ok.Should().BeTrue();

            var session = Player;
            session.Position.Should().Be(TimeSpan.FromSeconds(95.6));
            session.IsPlaying.Should().BeTrue();
            _time.Advance(TimeSpan.FromSeconds(2));
            Player.Position.Should().Be(TimeSpan.FromSeconds(97.6));
        }

        [Fact]
        public async Task Seek_PastTheEnd_GoesToTheEnd()
        {
            _media.PlayPause(FakeMediaController.PlayerId);

            (await Run("media.seek", Seconds(5000))).Ok.Should().BeTrue();

            Player.Position.Should().Be(TimeSpan.FromSeconds(214));
        }

        [Fact]
        public async Task Seek_Negative_IsRefused()
        {
            (await Run("media.seek", Seconds(-1))).Code.Should().Be(ActionErrorCode.InvalidArguments);
        }

        [Fact]
        public async Task Seek_InATrackWithoutALength_Fails()
        {
            _selection.Choose(FakeMediaController.RadioId);

            var outcome = await Run("media.seek", Seconds(10));

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("Edge does not offer moving in the track");
        }

        [Fact]
        public async Task PlayPause_Flips()
        {
            (await Run("media.playPause")).Ok.Should().BeTrue();
            Player.IsPlaying.Should().BeFalse();

            (await Run("media.playPause")).Ok.Should().BeTrue();
            Player.IsPlaying.Should().BeTrue();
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
            Player.Position.Should().Be(TimeSpan.Zero);
        }

        [Theory]
        [InlineData("media.playPause")]
        [InlineData("media.next")]
        [InlineData("media.prev")]
        [InlineData("media.seek")]
        [InlineData("media.setVolume")]
        public async Task NothingPlaying_Fails(string action)
        {
            _media.Stop();

            var outcome = await Run(action, action is "media.seek" or "media.setVolume" ? Seconds(10) : null);

            outcome.Code.Should().Be(ActionErrorCode.Failed);
            outcome.Error.Should().Be("Nothing is playing");
        }
    }
}
