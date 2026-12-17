using DeskDash.Platform.Windows.Media;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Media
{
    /// <summary>
    /// The real media sessions. Only reads: play, pause and skipping would change what the user is listening to.
    /// Works whether something plays or not.
    /// </summary>
    [Trait("Category", "Hardware")]
    public sealed class WindowsMediaControllerHardwareTests
    {
        private readonly WindowsMediaController _media = new();

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void CurrentSession_ReadsWithoutThrowing_AndHasASourceWhenThere()
        {
            var session = _media.GetCurrentSession();

            if (session is not null)
            {
                session.SourceName.Should().NotBeNullOrWhiteSpace();
                if (session.Duration is { } duration)
                {
                    duration.Should().BePositive();
                    session.Position.Should().NotBeNull();
                    session.Position!.Value.Should().BeGreaterThanOrEqualTo(TimeSpan.Zero).And.BeLessThanOrEqualTo(duration);
                }
            }
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Art_IsAKnownImage_AndTheSameInstanceOnTheNextRead()
        {
            if (_media.GetCurrentSession() is null)
            {
                _media.GetArt().Should().BeNull();
                return;
            }

            var art = _media.GetArt();
            _media.GetCurrentSession();
            var again = _media.GetArt();

            if (art is not null)
            {
                ImageKind.Of(art.Bytes).Should().Be(art.ContentType);
                again.Should().BeSameAs(art);
            }
        }
    }
}
