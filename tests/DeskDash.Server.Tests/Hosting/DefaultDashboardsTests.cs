using DeskDash.Server.Hosting;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Hosting
{
    public class DefaultDashboardsTests : IDisposable
    {
        private readonly string _root = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        public DefaultDashboardsTests() => Directory.CreateDirectory(_root);

        public void Dispose() => Directory.Delete(_root, recursive: true);

        [Fact]
        public void CopyIfMissing_CopiesTheShippedDashboards_OnlyTheFirstTime()
        {
            var source = Path.Combine(_root, "shipped");
            var target = Path.Combine(_root, "dashboards");
            Directory.CreateDirectory(source);
            File.WriteAllText(Path.Combine(source, "pc.json"), "{}");

            DefaultDashboards.CopyIfMissing(source, target).Should().BeTrue();
            File.Exists(Path.Combine(target, "pc.json")).Should().BeTrue();
            Directory.Exists(target + ".tmp").Should().BeFalse();

            File.Delete(Path.Combine(target, "pc.json"));
            DefaultDashboards.CopyIfMissing(source, target).Should().BeFalse();
            File.Exists(Path.Combine(target, "pc.json")).Should().BeFalse("a deleted dashboard stays deleted");
        }

        [Fact]
        public async Task MoveDirectory_WaitsForAFileThatSomethingStillHoldsOpen()
        {
            var from = Path.Combine(_root, "from");
            var to = Path.Combine(_root, "to");
            Directory.CreateDirectory(from);
            var held = new FileStream(Path.Combine(from, "a.json"), FileMode.Create, FileAccess.Write, FileShare.None);

            // What an antivirus scan does: the file stays open for a moment after it was written.
            var release = Task.Run(async () =>
            {
                await Task.Delay(300);
                await held.DisposeAsync();
            }, TestContext.Current.CancellationToken);

            DefaultDashboards.MoveDirectory(from, to);
            await release;

            File.Exists(Path.Combine(to, "a.json")).Should().BeTrue();
            Directory.Exists(from).Should().BeFalse();
        }

        [Fact]
        public void MoveDirectory_GivesUp_WhenTheFileStaysOpen()
        {
            var from = Path.Combine(_root, "from");
            Directory.CreateDirectory(from);
            using var held = new FileStream(Path.Combine(from, "a.json"), FileMode.Create, FileAccess.Write, FileShare.None);

            var move = () => DefaultDashboards.MoveDirectory(from, Path.Combine(_root, "to"), attempts: 3, delayMs: 10);

            move.Should().Throw<IOException>();
        }
    }
}
