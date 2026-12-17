using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>Which app media.now follows, from the apps there are at each look.</summary>
    public class MediaSelectionTests
    {
        private readonly MediaSelection _selection = new(new FakeMediaController(new ManualTimeProvider()));

        private static MediaSource Spotify(bool playing, bool current = false) => new("Spotify.exe", "Spotify", playing, current);

        private static MediaSource Edge(bool playing, bool current = false) => new("MSEdge", "Edge", playing, current);

        [Fact]
        public void NothingThere_Nothing()
        {
            _selection.Follow([]).Should().BeNull();
        }

        [Fact]
        public void TheCurrentPlays_ItIsShown()
        {
            _selection.Follow([Spotify(playing: true), Edge(playing: true, current: true)]).Should().Be("MSEdge");
        }

        [Fact]
        public void TheCurrentIsPaused_AnotherPlays_TheOneThatPlays()
        {
            // Windows keeps a paused app as current while another plays: the one that plays is what you hear.
            _selection.Follow([Spotify(playing: false, current: true), Edge(playing: true)]).Should().Be("MSEdge");
        }

        [Fact]
        public void NoneThatPlays_TheCurrent()
        {
            _selection.Follow([Spotify(playing: false), Edge(playing: false, current: true)]).Should().Be("MSEdge");
        }

        [Fact]
        public void TheFollowedIsPaused_ItStays_EvenWhenAnotherPlaysOn()
        {
            _selection.Follow([Spotify(playing: true, current: true), Edge(playing: true)]).Should().Be("Spotify.exe");

            _selection.Follow([Spotify(playing: false, current: true), Edge(playing: true)]).Should().Be("Spotify.exe", "paused from the phone: play it again there");
        }

        [Fact]
        public void AnotherStartsPlaying_ItIsFollowed()
        {
            _selection.Follow([Spotify(playing: true, current: true), Edge(playing: false)]).Should().Be("Spotify.exe");

            _selection.Follow([Spotify(playing: true), Edge(playing: true, current: true)]).Should().Be("MSEdge");
        }

        [Fact]
        public void TheFollowedGoesAway_TheRuleOfAFirstLook()
        {
            _selection.Follow([Spotify(playing: true, current: true), Edge(playing: false)]).Should().Be("Spotify.exe");

            _selection.Follow([Edge(playing: false, current: true)]).Should().Be("MSEdge");
        }

        [Fact]
        public void AChosenApp_IsShown_WhatEverPlays_AndDroppedWhenItGoesAway()
        {
            _selection.Choose(FakeMediaController.RadioId);
            MediaSource[] both = [new(FakeMediaController.PlayerId, "Fake Player", true, true), new(FakeMediaController.RadioId, "Edge", false, false)];

            _selection.Follow(both).Should().Be(FakeMediaController.RadioId);
            _selection.Chosen.Should().Be(FakeMediaController.RadioId);

            _selection.Follow([both[0]]).Should().Be(FakeMediaController.PlayerId);
            _selection.Chosen.Should().BeNull("back to auto");
        }

        [Fact]
        public void Choose_Auto_GoesBackToFollowing()
        {
            _selection.Choose(FakeMediaController.RadioId);

            _selection.Choose(MediaSelection.Auto);

            _selection.Chosen.Should().BeNull();
        }

        [Fact]
        public void Choose_AnAppThatIsNotThere_Throws()
        {
            var act = () => _selection.Choose("Nope.exe");

            act.Should().Throw<PlatformException>().WithMessage("No app plays as Nope.exe now");
        }
    }
}
