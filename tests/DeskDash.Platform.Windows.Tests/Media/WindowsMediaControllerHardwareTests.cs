using DeskDash.Platform.Windows.Media;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Media
{
    /// <summary>
    /// The real media sessions. Only reads: play, pause, skipping and the app's volume would change what the user is
    /// listening to. Works whether something plays or not.
    /// </summary>
    [Trait("Category", "Hardware")]
    public sealed class WindowsMediaControllerHardwareTests : IDisposable
    {
        private readonly WindowsMediaController _media = new();

        public void Dispose() => _media.Dispose();

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Sources_EachReadsWithoutThrowing_UnderItsOwnId()
        {
            var sources = _media.GetSources();

            sources.Select(s => s.Id).Should().OnlyHaveUniqueItems();
            sources.Count(s => s.IsCurrent).Should().BeLessThanOrEqualTo(1);
            foreach (var source in sources)
            {
                source.Name.Should().NotBeNullOrWhiteSpace();
                var session = _media.GetSession(source.Id);
                if (session is null)
                {
                    continue; // closed in between
                }

                session.SourceId.Should().Be(source.Id);
                if (session.Duration is { } duration)
                {
                    duration.Should().BePositive();
                    session.Position.Should().NotBeNull();
                    session.Position!.Value.Should().BeGreaterThanOrEqualTo(TimeSpan.Zero).And.BeLessThanOrEqualTo(duration);
                }

                if (_media.GetAppVolume(source.Id) is { } volume)
                {
                    volume.Should().BeInRange(0, 100);
                }
            }
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Art_IsAKnownImage_AndTheSameInstanceOnTheNextRead()
        {
            var first = _media.GetSources().FirstOrDefault();
            if (first is null || _media.GetSession(first.Id) is null)
            {
                return;
            }

            var art = _media.GetArt();
            _media.GetSession(first.Id);
            var again = _media.GetArt();

            if (art is not null)
            {
                ImageKind.Of(art.Bytes).Should().Be(art.ContentType);
                again.Should().BeSameAs(art);
            }
        }
    }
}
