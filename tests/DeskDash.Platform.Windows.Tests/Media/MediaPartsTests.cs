using DeskDash.Platform.Windows.Media;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Media
{
    public class MediaSourceNamesTests
    {
        [Theory]
        [InlineData("Spotify.exe", "Spotify")]
        [InlineData("MSEdge", "Edge")]
        [InlineData("Chrome", "Chrome")]
        [InlineData("chrome.exe", "Chrome")]
        [InlineData("308046B0AF4A39CB", "Firefox")]
        [InlineData("firefox.exe", "Firefox")]
        [InlineData("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify")]
        [InlineData("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "ZuneMusic")]
        [InlineData("VideoLAN.VLC", "VLC")]
        [InlineData(@"C:\Program Files\Foo\musicbee.exe", "Musicbee")]
        [InlineData("", "Unknown app")]
        public void FromAppId(string appId, string expected)
        {
            MediaSourceNames.FromAppId(appId).Should().Be(expected);
        }
    }

    public class MediaTimelineTests
    {
        private static readonly DateTimeOffset Updated = new(2026, 12, 17, 12, 0, 0, TimeSpan.Zero);

        private static TimeSpan S(double seconds) => TimeSpan.FromSeconds(seconds);

        [Fact]
        public void NoLength_NoPositionOrDuration()
        {
            MediaTimeline.Read(S(0), S(0), S(12), Updated, Updated, playing: true).Should().Be(((TimeSpan?)null, (TimeSpan?)null));
        }

        [Fact]
        public void Playing_AddsTheTimeSinceTheAppReported()
        {
            MediaTimeline.Read(S(0), S(200), S(30), Updated, Updated.AddSeconds(4), playing: true)
                .Should().Be(((TimeSpan?)S(34), (TimeSpan?)S(200)));
        }

        [Fact]
        public void Paused_KeepsTheReportedPosition()
        {
            MediaTimeline.Read(S(0), S(200), S(30), Updated, Updated.AddSeconds(4), playing: false)
                .Should().Be(((TimeSpan?)S(30), (TimeSpan?)S(200)));
        }

        [Fact]
        public void FromTheStartTime_AndKeptWithinTheTrack()
        {
            MediaTimeline.Read(S(10), S(110), S(15), Updated, Updated, playing: false).Position.Should().Be(S(5));
            MediaTimeline.Read(S(0), S(100), S(95), Updated, Updated.AddSeconds(30), playing: true).Position.Should().Be(S(100));
            MediaTimeline.Read(S(10), S(110), S(0), Updated, Updated, playing: false).Position.Should().Be(TimeSpan.Zero);
        }

        [Fact]
        public void UpdateTimeNeverSet_NothingAdded()
        {
            MediaTimeline.Read(S(0), S(200), S(30), new DateTimeOffset(1601, 1, 1, 0, 0, 0, TimeSpan.Zero), Updated, playing: true)
                .Position.Should().Be(S(30));
        }
    }

    public class ImageKindTests
    {
        [Theory]
        [InlineData(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a }, "image/png")]
        [InlineData(new byte[] { 0xff, 0xd8, 0xff, 0xe0 }, "image/jpeg")]
        [InlineData(new byte[] { 0x47, 0x49, 0x46, 0x38, 0x39, 0x61 }, "image/gif")]
        [InlineData(new byte[] { 0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50 }, "image/webp")]
        [InlineData(new byte[] { 0x42, 0x4d, 0, 0 }, "image/bmp")]
        [InlineData(new byte[] { 0x3c, 0x73, 0x76, 0x67 }, null)]
        [InlineData(new byte[0], null)]
        public void Of(byte[] bytes, string? expected)
        {
            ImageKind.Of(bytes).Should().Be(expected);
        }
    }
}
