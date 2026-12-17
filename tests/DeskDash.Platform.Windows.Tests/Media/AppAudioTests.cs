using DeskDash.Platform.Windows.Media;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Media
{
    public class MediaSourceIdsTests
    {
        [Fact]
        public void Of_TheAppsId_ASecondSessionOfTheSameAppNumbered()
        {
            MediaSourceIds.Of(["Spotify.exe", "Chrome", "Chrome", "MSEdge", "Chrome"])
                .Should().Equal("Spotify.exe", "Chrome", "Chrome#2", "MSEdge", "Chrome#3");
        }

        [Theory]
        [InlineData("Chrome#2", "Chrome")]
        [InlineData("Chrome", "Chrome")]
        [InlineData("Spotify.exe", "Spotify.exe")]
        [InlineData("Odd#name", "Odd#name")]
        [InlineData("#2", "#2")]
        public void AppOf(string sourceId, string expected)
        {
            MediaSourceIds.AppOf(sourceId).Should().Be(expected);
        }
    }

    public class AppAudioTests
    {
        private const string SpotifyStore = @"{0.0.0.00000000}.{guid}|\Device\HarddiskVolume3\Program Files\WindowsApps\SpotifyAB.SpotifyMusic_1.250.1_x64__zpdnekdrzrea0\Spotify.exe%b{00000000-0000-0000-0000-000000000000}";

        [Theory]
        [InlineData("Spotify.exe", "Spotify", true)]
        [InlineData("Spotify.exe", "spotify", true)]
        [InlineData("MSEdge", "msedge", true)]
        [InlineData("Chrome", "chrome", true)]
        [InlineData("308046B0AF4A39CB", "firefox", true)]
        [InlineData(@"C:\Program Files\VideoLAN\VLC\vlc.exe", "vlc", true)]
        [InlineData("Spotify.exe", "chrome", false)]
        [InlineData("MSEdge", "msedgewebview2", false)]
        [InlineData("", "", false)]
        public void DesktopApps_ByTheProgramsName(string appId, string process, bool expected)
        {
            AppAudio.Matches(appId, process, @"{0.0.0.00000000}|\Device\HarddiskVolume3\x.exe").Should().Be(expected);
        }

        [Fact]
        public void StoreApps_ByThePackageInThePath_OrTheProgramsName()
        {
            AppAudio.Matches("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify", SpotifyStore).Should().BeTrue();
            AppAudio.Matches("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!App", "SomeHelper", SpotifyStore).Should().BeTrue();
            AppAudio.Matches("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "Spotify", SpotifyStore).Should().BeFalse();
        }
    }
}
