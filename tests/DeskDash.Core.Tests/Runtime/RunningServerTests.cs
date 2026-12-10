using System.Diagnostics;
using DeskDash.Core.Runtime;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Runtime
{
    public sealed class RunningServerTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, RunningServer.FileName);

        public RunningServerTests() => Directory.CreateDirectory(_folder);

        public void Dispose() => Directory.Delete(_folder, recursive: true);

        private static RunningServer This(DateTimeOffset? startedAt = null)
        {
            using var process = Process.GetCurrentProcess();
            return new RunningServer(process.Id, 5267, ["http://0.0.0.0:5267"], "1.0.0", startedAt ?? process.StartTime.ToUniversalTime());
        }

        [Fact]
        public void Written_ReadsBack()
        {
            var server = This();

            server.Write(File);

            var read = RunningServer.Read(File)!;
            read.Should().BeEquivalentTo(server);
            System.IO.File.ReadAllText(File).Should().Contain("\"processId\"").And.Contain("\"port\": 5267");
        }

        [Fact]
        public void MissingOrBroken_IsNull()
        {
            RunningServer.Read(File).Should().BeNull();
            System.IO.File.WriteAllText(File, "{ half");
            RunningServer.Read(File).Should().BeNull();
        }

        [Fact]
        public void Delete_OnlyRemovesItsOwnFile()
        {
            This().Write(File);

            RunningServer.Delete(File, processId: 1);
            System.IO.File.Exists(File).Should().BeTrue("another server wrote it");

            RunningServer.Delete(File, Environment.ProcessId);
            System.IO.File.Exists(File).Should().BeFalse();
        }

        [Fact]
        public void IsAlive_ChecksTheProcessAndWhenItStarted()
        {
            This().IsAlive().Should().BeTrue();
            This(startedAt: DateTimeOffset.UtcNow.AddDays(-1)).IsAlive().Should().BeFalse("the id was reused by a later process");
            (This() with { ProcessId = int.MaxValue - 7 }).IsAlive().Should().BeFalse();
        }
    }
}
