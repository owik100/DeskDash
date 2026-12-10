using DeskDash.Server.Logs;
using FluentAssertions;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DeskDash.Server.Tests.Api
{
    public sealed class FileLoggingTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"), "logs");
        private readonly Clock _time = new();

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(Path.GetDirectoryName(_folder)!, recursive: true);
            }
        }

        [Fact]
        public void Lines_GoToTodaysFile_WithTimeLevelAndSource()
        {
            var provider = new FileLoggerProvider(_folder, _time, new LogSwitch(true));
            var logger = provider.CreateLogger("DeskDash.Test");

            logger.LogInformation("Paired {Name}", "Pixel 7");
            logger.LogError(new InvalidOperationException("boom"), "Failed");
            var file = provider.CurrentFile;
            provider.Dispose();

            Path.GetFileName(file).Should().Be($"deskdash-{_time.GetLocalNow():yyyy-MM-dd}.log");
            var text = File.ReadAllText(file);
            text.Should().Contain("info DeskDash.Test: Paired Pixel 7");
            text.Should().Contain("fail DeskDash.Test: Failed").And.Contain("InvalidOperationException: boom");
        }

        [Fact]
        public void FilesOlderThanAWeek_AreDeleted()
        {
            Directory.CreateDirectory(_folder);
            var today = DateOnly.FromDateTime(_time.GetLocalNow().DateTime);
            var old = Path.Combine(_folder, $"deskdash-{today.AddDays(-7):yyyy-MM-dd}.log");
            var recent = Path.Combine(_folder, $"deskdash-{today.AddDays(-6):yyyy-MM-dd}.log");
            var other = Path.Combine(_folder, "notes.txt");
            foreach (var file in new[] { old, recent, other })
            {
                File.WriteAllText(file, "x");
            }

            var provider = new FileLoggerProvider(_folder, _time, new LogSwitch(true));
            provider.CreateLogger("DeskDash.Test").LogInformation("start");
            provider.Dispose();

            File.Exists(old).Should().BeFalse();
            File.Exists(recent).Should().BeTrue("kept 7 days, today included");
            File.Exists(other).Should().BeTrue("only the server's own logs");
        }

        [Fact]
        public void TurnedOff_WritesNothing_UntilTurnedOnAgain()
        {
            var logSwitch = new LogSwitch(false);
            var provider = new FileLoggerProvider(_folder, _time, logSwitch);
            var logger = provider.CreateLogger("DeskDash.Test");

            logger.LogWarning("while off");
            logSwitch.WriteToFile = true;
            logger.LogWarning("while on");
            var file = provider.CurrentFile;
            provider.Dispose();

            var text = File.ReadAllText(file);
            text.Should().Contain("while on").And.NotContain("while off");
        }

        [Fact]
        public void TheBuffer_KeepsTheLastLines_AndGivesThoseAfterAnId()
        {
            var buffer = new LogBuffer();
            for (var i = 1; i <= LogBuffer.Capacity + 5; i++)
            {
                buffer.Add(_time.GetLocalNow(), "info", "Test", $"line {i}", null);
            }

            var (all, missedAll) = buffer.After(0, 10);
            all.Select(e => e.Message).Should().Equal(Enumerable.Range(LogBuffer.Capacity - 4, 10).Select(i => $"line {i}"));
            missedAll.Should().BeTrue("older lines are left out");

            var (next, missedNext) = buffer.After(LogBuffer.Capacity + 3, 500);
            next.Select(e => e.Id).Should().Equal(LogBuffer.Capacity + 4, LogBuffer.Capacity + 5);
            missedNext.Should().BeFalse();

            buffer.After(LogBuffer.Capacity + 5, 500).Entries.Should().BeEmpty();
            buffer.After(3, 500).Missed.Should().BeTrue("line 4 and the next ones are gone from memory");
            buffer.After(999_999, 1).Entries.Single().Id.Should().Be(LogBuffer.Capacity + 5, "an id from before a restart starts over");
        }

        private sealed class Clock : TimeProvider
        {
            public override DateTimeOffset GetUtcNow() => new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        }
    }
}
