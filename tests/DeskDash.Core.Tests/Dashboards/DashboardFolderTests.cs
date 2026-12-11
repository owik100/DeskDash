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
        public void AFileWithAByteOrderMark_IsRead()
        {
            // As Notepad's "UTF-8 with BOM" and Windows PowerShell 5.1's Set-Content -Encoding UTF8 save it.
            File.WriteAllText(Path.Combine(_path, "d.json"), Dashboard("d", "D"), new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

            _folder.Find("d")!.Name.Should().Be("D");
            _folder.Problems().Should().BeEmpty();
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

        [Fact]
        public void Problems_ListSkippedFilesWithTheirErrors()
        {
            Write("1-main.json", Dashboard("d", "Main"));
            Write("2-copy.json", Dashboard("d", "Copy"));
            Write("bad.json", """{ "id": "bad", "name": "Bad", "pages": [] }""");

            var problems = _folder.Problems();

            problems.Select(p => p.File).Should().Equal("2-copy.json", "bad.json");
            problems[0].Errors.Should().ContainSingle().Which.Should().Contain("already used by 1-main.json");
            problems[1].Errors.Should().ContainSingle().Which.Should().Contain("at least one page");
        }

        [Fact]
        public void Save_NewDashboard_GoesToIdJson()
        {
            var result = _folder.Save(NewDashboard("new", "New"));

            result.Should().Be(new DashboardSaveResult([], "new.json", Created: true));
            _folder.Find("new")!.Name.Should().Be("New");
            File.Exists(Path.Combine(_path, "new.json")).Should().BeTrue();
            Directory.GetFiles(_path, "*.tmp").Should().BeEmpty();
        }

        [Fact]
        public void Save_ExistingDashboard_OverwritesItsOwnFile()
        {
            Write("my-layout.json", Dashboard("d", "Before"));

            var result = _folder.Save(NewDashboard("d", "After"));

            result.Should().Be(new DashboardSaveResult([], "my-layout.json", Created: false));
            Directory.GetFiles(_path).Select(Path.GetFileName).Should().Equal("my-layout.json");
            _folder.Find("d")!.Name.Should().Be("After");
        }

        [Fact]
        public void Save_WhenIdJsonHoldsSomethingElse_PicksAFreeName()
        {
            Write("d.json", """{ "broken": true }""");

            var result = _folder.Save(NewDashboard("d", "D"));

            result.File.Should().Be("d-2.json");
            File.ReadAllText(Path.Combine(_path, "d.json")).Should().Be("""{ "broken": true }""", "a file of the user is never overwritten");
        }

        [Fact]
        public void Save_InvalidDashboard_WritesNothing()
        {
            var result = _folder.Save(NewDashboard("d", "D") with { Pages = [] });

            result.Saved.Should().BeFalse();
            result.Errors.Should().ContainSingle().Which.Should().Contain("at least one page");
            Directory.GetFiles(_path).Should().BeEmpty();
        }

        [Fact]
        public void Save_WritesJsonThatReadsBackTheSame()
        {
            var dashboard = NewDashboard("d", "D");

            _folder.Save(dashboard);

            var read = DashboardJson.Read(File.ReadAllBytes(Path.Combine(_path, "d.json")));
            read.Errors.Should().BeEmpty();
            // The grid it left out is written as the profile's.
            read.Dashboard.Should().BeEquivalentTo(dashboard with { Columns = 4, Rows = 8 });
        }

        [Fact]
        public void Delete_RemovesTheFile()
        {
            Write("d.json", Dashboard("d", "D"));

            _folder.Delete("d").Should().BeTrue();
            _folder.Delete("d").Should().BeFalse();

            File.Exists(Path.Combine(_path, "d.json")).Should().BeFalse();
            _folder.All().Should().BeEmpty();
        }

        [Fact]
        public void Save_WhileAnotherProgramHoldsTheFile_SaysSo_AndKeepsTheFile()
        {
            Write("d.json", Dashboard("d", "Before"));
            _folder.Find("d").Should().NotBeNull();

            using (new FileStream(Path.Combine(_path, "d.json"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                var save = () => _folder.Save(NewDashboard("d", "After"));

                save.Should().Throw<IOException>().WithMessage("d.json could not be written: *Another program*");
            }

            Directory.GetFiles(_path).Select(Path.GetFileName).Should().Equal("d.json");
            _folder.Find("d")!.Name.Should().Be("Before");
        }

        [Fact]
        public void Delete_WhileAnotherProgramHoldsTheFile_SaysSo()
        {
            Write("d.json", Dashboard("d", "D"));
            _folder.Find("d").Should().NotBeNull();

            using (new FileStream(Path.Combine(_path, "d.json"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                var delete = () => _folder.Delete("d");

                delete.Should().Throw<IOException>().WithMessage("d.json could not be deleted: *");
            }

            _folder.Delete("d").Should().BeTrue("the file is free again");
        }

        [Fact]
        public void Changed_IsRaisedForSavesDeletesAndEditsByHand_ButNotForTheFirstRead()
        {
            Write("a.json", Dashboard("a", "A"));
            var raised = 0;
            _folder.Changed += () => raised++;

            _folder.All();
            raised.Should().Be(0);

            _folder.Save(NewDashboard("b", "B"));
            raised.Should().Be(1);

            Write("a.json", Dashboard("a", "A, edited by hand"));
            _folder.All();
            raised.Should().Be(2);

            _folder.Delete("b");
            raised.Should().Be(3);

            _folder.All();
            raised.Should().Be(3, "nothing changed since the last look");
        }

        [Fact]
        public void FileLockedWhileSaving_KeepsThePreviousVersion_AndIsReadOnceUnlocked()
        {
            Write("d.json", Dashboard("d", "Before"));
            _folder.Find("d")!.Name.Should().Be("Before");
            var raised = 0;
            _folder.Changed += () => raised++;

            // An editor has written the new text and still holds the file: its time stamp won't change again.
            Write("d.json", Dashboard("d", "After, longer"));
            using (new FileStream(Path.Combine(_path, "d.json"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                _folder.Find("d")!.Name.Should().Be("Before");
                _folder.All();
                _folder.Problems().Should().BeEmpty();
                raised.Should().Be(0);
            }

            _folder.Find("d")!.Name.Should().Be("After, longer");
            raised.Should().Be(1);
            _log.Warnings.Should().ContainSingle().Which.Should().Contain("could not be read");
        }

        [Fact]
        public void NewFileLocked_IsAProblem_UntilItCanBeRead()
        {
            Write("d.json", Dashboard("d", "D"));
            using (new FileStream(Path.Combine(_path, "d.json"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                _folder.All().Should().BeEmpty();
                _folder.Problems().Should().ContainSingle().Which.Errors[0].Should().StartWith("Could not be read");
            }

            _folder.Find("d")!.Name.Should().Be("D");
            _folder.Problems().Should().BeEmpty();
        }

        private static Dashboard NewDashboard(string id, string name) => new()
        {
            Id = id,
            Name = name,
            Pages = [new DashboardPage { Id = "p", Name = "P", Widgets = [new DashboardWidget { Id = "w", Kind = "value", Bind = new Dictionary<string, string> { ["value"] = "cpu.usage" } }] }],
        };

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
