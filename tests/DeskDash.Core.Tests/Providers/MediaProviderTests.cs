using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class MediaProviderTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly FakeMediaController _media;
        private readonly MediaArtCache _arts = new();
        private readonly MediaSelection _selection;
        private readonly MediaProvider _provider;
        private readonly DataStore _store;

        public MediaProviderTests()
        {
            _media = new FakeMediaController(_time);
            _selection = new MediaSelection(_media);
            _provider = new MediaProvider(_media, _arts, _selection);
            _store = new DataStore(_time);
            _store.Register(_provider.Keys);
        }

        private JsonObject Now()
        {
            _provider.Collect(_store);
            return _store.Get("media.now")!.Value!.AsObject();
        }

        [Fact]
        public void Keys_AreMediaNowUnderTheMediaFeature()
        {
            _provider.Keys.Select(k => (k.Key, k.Type, k.Feature)).Should().Equal(
                ("media.now", DataValueType.Object, PlatformFeature.Media));
        }

        [Fact]
        public void Keys_AreReadOnlyWhileWatched()
        {
            // Privacy: what plays is read only while a widget shows it.
            _provider.Keys.Should().OnlyContain(k => k.Cost == DataCost.OnDemand);
        }

        [Fact]
        public void Collect_PublishesTheTrackItsSourceAndControls()
        {
            var now = Now();

            now["title"]!.GetValue<string>().Should().Be("Paper Lanterns");
            now["artist"]!.GetValue<string>().Should().Be("Northwind Quartet");
            now["album"]!.GetValue<string>().Should().Be("Low Tide");
            JsonNode.DeepEquals(now["source"], new JsonObject { ["id"] = "FakePlayer.exe", ["name"] = "Fake Player" })
                .Should().BeTrue();
            now["playing"]!.GetValue<bool>().Should().BeTrue();
            now["canPlayPause"]!.GetValue<bool>().Should().BeTrue();
            now["canPrev"]!.GetValue<bool>().Should().BeTrue();
            now["canNext"]!.GetValue<bool>().Should().BeTrue();
            now["canSeek"]!.GetValue<bool>().Should().BeTrue();
            now["position"]!.GetValue<int>().Should().Be(0);
            now["duration"]!.GetValue<int>().Should().Be(214);
        }

        [Fact]
        public void Collect_PositionInWholeSeconds_MovesOnlyWhilePlaying()
        {
            _time.Advance(TimeSpan.FromSeconds(12.7));
            Now()["position"]!.GetValue<int>().Should().Be(12);

            _media.PlayPause(FakeMediaController.PlayerId);
            _time.Advance(TimeSpan.FromSeconds(30));
            var paused = Now();
            paused["playing"]!.GetValue<bool>().Should().BeFalse();
            paused["position"]!.GetValue<int>().Should().Be(12);
        }

        [Fact]
        public void Collect_NothingPlaying_PublishesNull()
        {
            _media.Stop();

            _provider.Collect(_store);

            _store.Get("media.now")!.Value.Should().BeNull();
        }

        [Fact]
        public void Collect_UntimedSource_HasNoPositionDurationOrCover()
        {
            _selection.Choose(FakeMediaController.RadioId);

            var now = Now();

            now["title"]!.GetValue<string>().Should().Be("Night Shift Radio, live");
            now["album"].Should().BeNull();
            now["position"].Should().BeNull();
            now["duration"].Should().BeNull();
            now["art"].Should().BeNull();
            now["color"].Should().BeNull("a color is the cover's");
            now["canSeek"]!.GetValue<bool>().Should().BeFalse("there is no place to go to without a length");
        }

        [Fact]
        public void Collect_Cover_GoesToTheCacheUnderTheHashInTheValue()
        {
            var hash = Now()["art"]!.GetValue<string>();

            MediaArtCache.IsId(hash).Should().BeTrue();
            var art = _arts.Get(hash)!;
            art.ContentType.Should().Be("image/png");
            art.Bytes.Take(8).Should().Equal(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
        }

        [Fact]
        public void Collect_NextTrack_HasItsOwnCover_AndTheOldOneIsStillKept()
        {
            var first = Now()["art"]!.GetValue<string>();
            _media.Next(FakeMediaController.PlayerId);

            var second = Now()["art"]!.GetValue<string>();

            second.Should().NotBe(first);
            _arts.Get(first).Should().NotBeNull();
            _arts.Get(second).Should().NotBeNull();
        }

        [Fact]
        public void Collect_Cover_ComesWithItsColor_EachTrackItsOwn()
        {
            var first = Now()["color"]!.GetValue<string>();
            _media.Next(FakeMediaController.PlayerId);
            var second = Now()["color"]!.GetValue<string>();

            first.Should().MatchRegex("^#[0-9a-f]{6}$");
            second.Should().MatchRegex("^#[0-9a-f]{6}$").And.NotBe(first);
        }

        [Fact]
        public void Collect_SameCover_IsHashedOnce()
        {
            var counting = new CountingMedia(_media);
            var provider = new MediaProvider(counting, _arts, new MediaSelection(counting));

            provider.Collect(_store);
            provider.Collect(_store);
            provider.Collect(_store);

            counting.ArtReads.Should().Be(3);
            _store.Get("media.now")!.Value!["art"]!.GetValue<string>().Should().MatchRegex("^[0-9a-f]{32}$");
        }

        [Fact]
        public void Collect_TrackEnds_NextOneStarts()
        {
            _time.Advance(TimeSpan.FromSeconds(214 + 5));

            var now = Now();

            now["title"]!.GetValue<string>().Should().Be("Glass Orchard");
            now["position"]!.GetValue<int>().Should().Be(5);
        }

        [Fact]
        public void Collect_ListsTheAppsToChooseFrom_AndFollowsByItself()
        {
            var now = Now();

            now["auto"]!.GetValue<bool>().Should().BeTrue();
            JsonNode.DeepEquals(now["sources"], new JsonArray(
                new JsonObject { ["id"] = "FakePlayer.exe", ["name"] = "Fake Player", ["playing"] = true },
                new JsonObject { ["id"] = "MSEdge", ["name"] = "Edge", ["playing"] = false })).Should().BeTrue(now["sources"]!.ToJsonString());
        }

        [Fact]
        public void Collect_ChosenApp_IsShown_NotAuto()
        {
            _selection.Choose(FakeMediaController.RadioId);

            var now = Now();

            now["source"]!["id"]!.GetValue<string>().Should().Be("MSEdge");
            now["auto"]!.GetValue<bool>().Should().BeFalse();
        }

        [Fact]
        public void Collect_Auto_AnotherAppStarts_ItIsShown_AndStaysWhenPaused()
        {
            Now()["title"]!.GetValue<string>().Should().Be("Paper Lanterns");

            _media.PlayPause(FakeMediaController.RadioId);
            Now()["title"]!.GetValue<string>().Should().Be("Night Shift Radio, live");

            _media.PlayPause(FakeMediaController.RadioId);
            var paused = Now();
            paused["title"]!.GetValue<string>().Should().Be("Night Shift Radio, live", "pausing keeps the app, to play it again");
            paused["playing"]!.GetValue<bool>().Should().BeFalse();
        }

        [Fact]
        public void Collect_TheAppsOwnVolume()
        {
            Now()["volume"]!.GetValue<int>().Should().Be(80);

            _media.SetAppVolume(FakeMediaController.PlayerId, 35);

            Now()["volume"]!.GetValue<int>().Should().Be(35);
        }

        /// <summary>Counts cover reads, to show the provider asks each time but hashes by reference.</summary>
        private sealed class CountingMedia(IMediaController inner) : IMediaController
        {
            public int ArtReads { get; private set; }

            public IReadOnlyList<MediaSource> GetSources() => inner.GetSources();

            public MediaSession? GetSession(string sourceId) => inner.GetSession(sourceId);

            public MediaArt? GetArt()
            {
                ArtReads++;
                return inner.GetArt();
            }

            public void PlayPause(string sourceId) => inner.PlayPause(sourceId);

            public void Next(string sourceId) => inner.Next(sourceId);

            public void Previous(string sourceId) => inner.Previous(sourceId);

            public void Seek(string sourceId, TimeSpan position) => inner.Seek(sourceId, position);

            public int? GetAppVolume(string sourceId) => inner.GetAppVolume(sourceId);

            public void SetAppVolume(string sourceId, int level) => inner.SetAppVolume(sourceId, level);
        }
    }

    public class MediaArtCacheTests
    {
        private static MediaArt Art(byte b) => new([b], "image/png");

        [Fact]
        public void Add_SameBytes_SameHash()
        {
            var cache = new MediaArtCache();

            cache.Add(Art(1)).Should().Be(cache.Add(Art(1)));
        }

        [Fact]
        public void Add_OverCapacity_DropsTheOldest()
        {
            var cache = new MediaArtCache();
            var hashes = Enumerable.Range(1, MediaArtCache.Capacity + 1).Select(i => cache.Add(Art((byte)i))).ToList();

            cache.Get(hashes[0]).Should().BeNull();
            hashes.Skip(1).Should().OnlyContain(h => cache.Get(h) != null);
        }

        [Fact]
        public void Get_UnknownHash_IsNull()
        {
            new MediaArtCache().Get("00000000000000000000000000000000").Should().BeNull();
        }

        [Fact]
        public void Add_SameBytesInAnotherCache_OtherId()
        {
            // The id is keyed by a secret of each server run: the same cover file elsewhere does not give it.
            new MediaArtCache().Add(Art(1)).Should().NotBe(new MediaArtCache().Add(Art(1)));
        }

        [Theory]
        [InlineData("0123456789abcdef0123456789abcdef", true)]
        [InlineData("0123456789ABCDEF0123456789abcdef", false)]
        [InlineData("0123456789abcdef", false)]
        [InlineData("0123456789abcdeg0123456789abcdef", false)]
        public void IsId(string text, bool expected)
        {
            MediaArtCache.IsId(text).Should().Be(expected);
        }
    }
}
