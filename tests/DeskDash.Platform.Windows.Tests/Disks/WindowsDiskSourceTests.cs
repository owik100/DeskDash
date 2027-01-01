using DeskDash.Platform.Windows.Disks;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Disks
{
    public class WindowsDiskSourceTests
    {
        private static readonly string SystemLetter = Path.GetPathRoot(Environment.SystemDirectory)![..1].ToUpperInvariant();

        [Theory]
        [InlineData(40, 60)]
        [InlineData(103, 0)]
        [InlineData(-2, 100)]
        [InlineData(100, 0)]
        public void ActivePercent_IsTheTimeNotIdle_WithinZeroAndHundred(double idle, double active)
        {
            WindowsDiskSource.ActivePercent(idle).Should().Be(active);
        }

        [Fact]
        public void Drives_ListTheSystemDrive_WithItsSpace()
        {
            using var source = new WindowsDiskSource(NullLogger<WindowsDiskSource>.Instance);

            var drives = source.Drives();

            drives.Select(d => d.Letter).Should().OnlyHaveUniqueItems().And.OnlyContain(l => l.Length == 1 && char.IsUpper(l[0]));
            var system = drives.Should().ContainSingle(d => d.Letter == SystemLetter).Subject;
            system.TotalBytes.Should().BePositive();
            system.FreeBytes.Should().BeInRange(0, system.TotalBytes);
        }

        [Fact]
        public void Activity_OfTheSystemDrive_IsRead()
        {
            using var source = new WindowsDiskSource(NullLogger<WindowsDiskSource>.Instance);

            source.Activity(SystemLetter).Should().BeNull("a rate needs a second reading: the first, just after the counters are made, would be a spike");
            var activity = source.Activity(SystemLetter);

            activity.Should().NotBeNull();
            activity!.ReadBytesPerSecond.Should().BeGreaterThanOrEqualTo(0);
            activity.WriteBytesPerSecond.Should().BeGreaterThanOrEqualTo(0);
            activity.ActivePercent.Should().BeInRange(0, 100);
        }

        [Fact]
        public void Activity_OfADriveThatIsNotThere_IsNothing()
        {
            using var source = new WindowsDiskSource(NullLogger<WindowsDiskSource>.Instance);
            var free = Enumerable.Range('A', 26).Select(c => ((char)c).ToString()).Except(DriveInfo.GetDrives().Select(d => d.Name[..1])).Last();

            source.Activity(free).Should().BeNull();
            source.Activity(free).Should().BeNull();
        }
    }
}
