using DeskDash.Core.Apps;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Apps
{
    /// <summary>What is the apps' own; the file itself is the shared list's (FeedListTests).</summary>
    public sealed class AppListTests : IDisposable
    {
        private const string Exe = @"C:\Program Files\obs-studio\bin\64bit\obs64.exe";

        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "apps.json");

        private AppList List() => new(File, NullLogger<AppList>.Instance);

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Theory]
        [InlineData(Exe, AppKind.File)]
        [InlineData(@"D:\Games\Game.URL", AppKind.File)]
        [InlineData(@"C:\Users\me\Desktop\OBS.lnk", AppKind.File)]
        [InlineData(@"C:\scripts\clean.bat", AppKind.File)]
        [InlineData(@"C:\scripts\clean.ps1", AppKind.File)]
        [InlineData(@"C:\notes.txt", AppKind.File)]
        [InlineData(@"C:\Tools", AppKind.File)]
        [InlineData(@"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App", AppKind.StartMenu)]
        [InlineData("https://example.com/a?b=c", AppKind.Web)]
        public void AnyFullPath_AnAppOfTheStartMenuAndAPage_MayBeOpened(string target, AppKind kind) => AppTarget.KindOf(target).Should().Be(kind);

        [Theory]
        [InlineData(null)]
        [InlineData(" ")]
        [InlineData("calc.exe")]
        [InlineData(@"..\obs64.exe")]
        [InlineData(@"C:obs64.exe")]
        [InlineData("cmd")]
        [InlineData(@"C:\a.exe"" /x ""b.exe")]
        [InlineData("C:\\a\n.exe")]
        [InlineData(@"shell:AppsFolder\")]
        [InlineData("shell:startup")]
        [InlineData("file:///c:/windows/system32/calc.exe")]
        [InlineData("ms-settings:display")]
        [InlineData("cmd /c calc")]
        public void AnythingElse_MayNot(string? target)
        {
            AppTarget.KindOf(target).Should().BeNull();
            FluentActions.Invoking(() => List().Add("x", target!)).Should().Throw<ArgumentException>();
        }

        [Fact]
        public void AnAppAdded_IsThereAfterARestart()
        {
            var app = List().Add(" OBS\r\n", Exe, " --startrecording ")!;

            app.Should().Be(new SavedApp(app.Id, "OBS", Exe, "--startrecording"));
            List().All().Should().Equal(app);
        }

        [Fact]
        public void TheSameAgain_IsNotAddedTwice_ButWithOtherArgumentsItIsAnother()
        {
            var list = List();
            var app = list.Add("OBS", Exe);

            list.Add("Again", Exe.ToUpperInvariant()).Should().Be(app);
            list.Add("Recording", Exe, "--startrecording").Should().NotBe(app);
            list.All().Should().HaveCount(2);
        }

        [Fact]
        public void Change_KeepsTheIdAndThePlace()
        {
            var list = List();
            var first = list.Add("OBS", Exe)!;
            list.Add("Page", "https://example.com/");

            list.Change(first.Id, "Record", "--startrecording").Should().Be(first with { Name = "Record", Arguments = "--startrecording" });
            List().All().Select(a => a.Name).Should().Equal("Record", "Page");
            list.Change(first.Id, "Record", " ")!.Arguments.Should().BeNull();
            list.Change("nope", "x", null).Should().BeNull();
        }

        [Fact]
        public void OnlyAProgramOrABatchFile_TakesArguments()
        {
            var list = List();

            list.Add("Batch", @"C:\clean.CMD", "--x")!.Arguments.Should().Be("--x");
            list.Add("Notes", @"C:\notes.txt", "--x")!.Arguments.Should().BeNull();
            list.Add("Page", "https://example.com/", "--x")!.Arguments.Should().BeNull();
            list.Add("Shortcut", @"C:\OBS.lnk", "--x")!.Arguments.Should().BeNull();
        }

        [Fact]
        public void AFileWithACommandInIt_IsNotRead()
        {
            Directory.CreateDirectory(_folder);
            System.IO.File.WriteAllText(File, """{ "apps": [ { "id": "a", "name": "x", "target": "cmd /c calc" } ] }""");

            List().All().Should().BeEmpty();
            FluentActions.Invoking(() => List().Add("OBS", Exe)).Should().Throw<InvalidDataException>("the file is left as it is");
        }

        [Fact]
        public void AFullList_TakesNoMore()
        {
            var list = List();
            for (var i = 0; i < AppList.Max; i++)
            {
                list.Add($"{i}", $"https://example.com/{i}").Should().NotBeNull();
            }

            list.Add("one more", "https://example.com/more").Should().BeNull();
        }
    }
}
