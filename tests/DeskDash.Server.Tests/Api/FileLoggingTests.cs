using DeskDash.Server.Hosting;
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
            var provider = new FileLoggerProvider(_folder, _time);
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

            var provider = new FileLoggerProvider(_folder, _time);
            provider.CreateLogger("DeskDash.Test").LogInformation("start");
            provider.Dispose();

            File.Exists(old).Should().BeFalse();
            File.Exists(recent).Should().BeTrue("kept 7 days, today included");
            File.Exists(other).Should().BeTrue("only the server's own logs");
        }

        private sealed class Clock : TimeProvider
        {
            public override DateTimeOffset GetUtcNow() => new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        }
    }
}
