using DeskDash.Core.Runtime;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Runtime
{
    public class FileReplaceTests
    {
        private readonly List<TimeSpan> _waits = [];

        [Fact]
        public void HeldForAMoment_TriesAgain_AndReplaces()
        {
            var tries = 0;

            FileReplace.Move("a.tmp", "a.json", (_, _) =>
            {
                if (++tries < 3)
                {
                    throw new UnauthorizedAccessException("Access to the path is denied.");
                }
            }, _waits.Add);

            tries.Should().Be(3);
            _waits.Should().HaveCount(2).And.OnlyContain(w => w > TimeSpan.Zero);
        }

        [Fact]
        public void HeldTheWholeTime_GivesUp_WithTheLastError()
        {
            var tries = 0;

            var act = () => FileReplace.Move("a.tmp", "a.json", (_, _) =>
            {
                tries++;
                throw new IOException("The process cannot access the file.");
            }, _waits.Add);

            act.Should().Throw<IOException>();
            tries.Should().Be(FileReplace.Tries);
            _waits.Sum(w => w.TotalMilliseconds).Should().BeLessThan(1500, "a save waits at most about a second");
        }

        [Fact]
        public void OtherErrors_AreNotTriedAgain()
        {
            var tries = 0;

            var act = () => FileReplace.Move("a.tmp", "a.json", (_, _) =>
            {
                tries++;
                throw new ArgumentException("bad path");
            }, _waits.Add);

            act.Should().Throw<ArgumentException>();
            tries.Should().Be(1);
        }

        [Fact]
        public void Move_ReplacesARealFile()
        {
            var folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, "devices.json");
            File.WriteAllText(path, "old");
            File.WriteAllText(path + ".tmp", "new");

            FileReplace.Move(path + ".tmp", path);

            File.ReadAllText(path).Should().Be("new");
            File.Exists(path + ".tmp").Should().BeFalse();
            Directory.Delete(folder, recursive: true);
        }
    }
}
