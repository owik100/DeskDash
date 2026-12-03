using DeskDash.Core.Dashboards;
using FluentAssertions;
using Microsoft.Extensions.Logging;
using Xunit;

namespace DeskDash.Core.Tests.Dashboards
{
    public sealed class DashboardFolderTests : IDisposable
    {
        private readonly string _path = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ListLogger _log = new();
        private readonly DashboardFolder _folder;

        public DashboardFolderTests()
        {
            Directory.CreateDirectory(_path);
            _folder = new DashboardFolder(_path, _log);
        }

        public void Dispose() => Directory.Delete(_path, recursive: true);

        [Fact]
        public void ReadsEveryValidFile_SortedByName()
        {
            Write("b.json", Dashboard("zeta", "Zeta"));
            Write("a.json", Dashboard("alpha", "Alpha"));
            Write("notes.txt", "not a dashboard");

            _folder.All().Select(d => d.Id).Should().Equal("alpha", "zeta");
            _folder.Find("zeta")!.Name.Should().Be("Zeta");
            _folder.Find("nope").Should().BeNull();
        }

        [Fact]
        public void BrokenFile_IsSkippedAndLoggedOnce()
        {
            Write("good.json", Dashboard("good", "Good"));
            Write("bad.json", """{ "id": "bad", "name": "Bad", "pages": [] }""");

            _folder.All().Select(d => d.Id).Should().Equal("good");
            _folder.All();

            _log.Warnings.Should().ContainSingle().Which.Should().Contain("bad.json").And.Contain("at least one page");
        }

        [Fact]
        public void ChangedFile_IsReadAgain_WithoutARestart()
        {
            Write("d.json", Dashboard("d", "Before"));
            _folder.Find("d")!.Name.Should().Be("Before");

            // A different length: the change shows even where file times are coarse.
            Write("d.json", Dashboard("d", "After, longer"));

            _folder.Find("d")!.Name.Should().Be("After, longer");
        }

        [Fact]
        public void DeletedFile_Disappears()
        {
            Write("d.json", Dashboard("d", "D"));
            _folder.All().Should().HaveCount(1);

            File.Delete(Path.Combine(_path, "d.json"));

            _folder.All().Should().BeEmpty();
        }

        [Fact]
        public void SameIdTwice_TheFirstFileByNameWins()
        {
            Write("1-main.json", Dashboard("d", "Main"));
            Write("2-copy.json", Dashboard("d", "Copy"));

            _folder.All().Should().ContainSingle().Which.Name.Should().Be("Main");
            _log.Warnings.Should().ContainSingle().Which.Should().Contain("2-copy.json").And.Contain("1-main.json");
        }

        [Fact]
        public void MissingFolder_MeansNoDashboards()
        {
            var folder = new DashboardFolder(Path.Combine(_path, "missing"), _log);

            folder.All().Should().BeEmpty();
            folder.All();

            _log.Warnings.Should().ContainSingle().Which.Should().Contain("does not exist");
        }

        private void Write(string name, string content) => File.WriteAllText(Path.Combine(_path, name), content);

        private static string Dashboard(string id, string name) =>
            $$"""{ "id": "{{id}}", "name": "{{name}}", "pages": [ { "id": "p", "name": "P" } ] }""";

        private sealed class ListLogger : ILogger<DashboardFolder>
        {
            public List<string> Warnings { get; } = [];

            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                if (logLevel == LogLevel.Warning)
                {
                    Warnings.Add(formatter(state, exception));
                }
            }
        }
    }
}
