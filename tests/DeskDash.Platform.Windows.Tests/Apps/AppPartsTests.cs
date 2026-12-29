using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Apps;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Apps
{
    /// <summary>The parts that need no real programs.</summary>
    public sealed class AppPartsTests
    {
        private const string Chrome = @"C:\Chrome\chrome.exe";

        private static readonly RunningProcess Browser = new(1, Chrome, null);
        private static readonly RunningProcess Store = new(2, @"C:\WindowsApps\Terminal\terminal.exe", "Terminal!App");

        [Fact]
        public void AProgram_IsFoundByItsPath_WhateverTheCase()
        {
            var app = new AppIdentity(Chrome.ToUpperInvariant(), null);

            AppMatch.Processes(app, [Browser, Store]).Should().Equal(Browser);
            AppMatch.Window(app, [Browser, Store], [new(10, 2, null), new(11, 1, "Chrome"), new(12, 1, null)])!.Handle.Should().Be(11, "the one used last is first");
        }

        [Fact]
        public void AStoreApp_IsFoundByItsId()
        {
            var app = new AppIdentity(null, "Terminal!App");

            AppMatch.Processes(app, [Browser, Store]).Should().Equal(Store);
            AppMatch.Window(app, [Browser, Store], [new(11, 1, null), new(10, 2, null)])!.Handle.Should().Be(10);
        }

        [Fact]
        public void AWebAppOfABrowser_IsNotTheBrowser_NorTheOtherWayRound()
        {
            var webApp = new AppWindow(20, 1, "Chrome._crx_mail");
            var browserWindow = new AppWindow(21, 1, "Chrome");

            AppMatch.Window(new AppIdentity(null, "Chrome._crx_mail"), [Browser], [browserWindow, webApp]).Should().Be(webApp);
            AppMatch.Window(new AppIdentity(Chrome, "Chrome"), [Browser], [webApp, browserWindow]).Should().Be(browserWindow);
            AppMatch.Window(new AppIdentity(Chrome, "Chrome"), [Browser], [webApp]).Should().BeNull();
        }

        [Theory]
        [InlineData(@"C:\Windows\System32\cmd.exe", null)]
        [InlineData(null, @"{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\cmd.exe")]
        public void ACommandPrompt_RunsOnlyWithAWindow_AsOthersStartItInTheBackground(string? path, string? appId)
        {
            var app = new AppIdentity(path, appId);
            var hidden = new RunningProcess(3, @"C:\Windows\System32\cmd.exe", null);

            AppMatch.Runs(app, [hidden], []).Should().BeFalse();
            AppMatch.Runs(app, [hidden], [new(12, 3, appId)]).Should().BeTrue();
            AppMatch.Runs(new AppIdentity(Chrome, null), [Browser], []).Should().BeTrue("another program may sit in the tray");
        }

        [Fact]
        public void AnAppOfUnknownPathAndId_IsNothing() =>
            AppMatch.Processes(new AppIdentity(null, null), [Browser, Store]).Should().BeEmpty();

        [Fact]
        public void ColorsUnderAHalfTransparentPixel_AreWholeAgain()
        {
            byte[] pixels = [100, 50, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0];

            IconPng.ToStraightAlpha(pixels);

            pixels.Should().Equal(199, 100, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0);
        }

        [Fact]
        public void AnIconWithoutAlpha_IsSolid()
        {
            byte[] pixels = [1, 2, 3, 0, 4, 5, 6, 0];

            IconPng.ToStraightAlpha(pixels);

            pixels.Should().Equal(1, 2, 3, 255, 4, 5, 6, 255);
        }

        [Theory]
        [InlineData("https://example.com/")]
        [InlineData("no-such-command-of-deskdash")]
        [InlineData("no-such-scheme-of-deskdash:x")]
        public void WhatIsNoPath_IsNeverGivenToTheShell(string target) =>
            FluentActions.Invoking(() => new WindowsAppLauncher(TimeProvider.System).Start(target, null)).Should().Throw<PlatformException>().WithMessage("Only apps, files and folders*");

        [Fact]
        public void AProgramThatIsGone_IsSaidToBe() =>
            FluentActions.Invoking(() => new WindowsAppLauncher(TimeProvider.System).Start(@"C:\no such folder\nothing.exe", null)).Should().Throw<PlatformException>().WithMessage("*not on the PC*");
    }

    /// <summary>Reads the Start menu and the running programs of this machine; starts nothing and brings nothing forward.</summary>
    [Trait("Category", "Hardware")]
    public sealed class WindowsAppLauncherHardwareTests
    {
        private readonly WindowsAppLauncher _launcher = new(TimeProvider.System);

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void AppsOfTheStartMenu_AreFoundByTheirTarget_AndHaveAnIcon()
        {
            var app = _launcher.Installed().First();

            _launcher.Exists(app.Target).Should().BeTrue();
            var icon = _launcher.GetIcon(app.Target)!;
            icon.Bytes.Take(4).Should().Equal(0x89, (byte)'P', (byte)'N', (byte)'G');
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void ThisTestProgram_Runs_AndOneThatIsNotThereDoesNot()
        {
            var own = Environment.ProcessPath!;

            _launcher.Running([own, @"C:\no such folder\nothing.exe"]).Should().Equal(own);
        }
    }
}
