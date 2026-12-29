using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Apps;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>apps.open through the dispatcher and apps.list; nothing is started for real.</summary>
    public sealed class AppActionsTests : IDisposable
    {
        private const string Exe = @"C:\Tools\tool.exe";

        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly FakeAppLauncher _launcher = new();
        private readonly FakeLinkOpener _links = new();
        private readonly AppList _apps;
        private readonly AppIcons _icons;
        private readonly AppsProvider _provider;
        private readonly DataStore _store = new(new ManualTimeProvider());
        private readonly ActionDispatcher _dispatcher;

        public AppActionsTests()
        {
            _apps = new AppList(Path.Combine(_folder, "apps.json"), NullLogger<AppList>.Instance);
            _icons = new AppIcons(_launcher, Path.Combine(_folder, "app-icons"));
            _provider = new AppsProvider(_apps, _launcher, _icons);
            _store.Register(_provider.Keys);
            _dispatcher = new ActionDispatcher([new OpenAppAction(_apps, _launcher, _links)], new FakePlatformCapabilities());
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private Task<ActionOutcome> Open(string id) =>
            _dispatcher.ExecuteAsync("apps.open", JsonSerializer.SerializeToElement(new { value = id }), TestContext.Current.CancellationToken).AsTask();

        private JsonArray Listed()
        {
            _provider.Collect(_store);
            return _store.Get(AppsProvider.Key)!.Value!.AsArray();
        }

        [Fact]
        public async Task AnApp_IsStarted_AndOnceItRuns_ComesToTheFront()
        {
            var app = _apps.Add("OBS", FakeAppLauncher.Obs)!;

            (await Open(app.Id)).Ok.Should().BeTrue();
            (await Open(app.Id)).Ok.Should().BeTrue();

            _launcher.Asked.Should().Equal($"start {FakeAppLauncher.Obs}", $"show {FakeAppLauncher.Obs}");
        }

        [Fact]
        public async Task AProgramWithArguments_IsStartedEachTime_AndNotSaidToRun()
        {
            var app = _apps.Add("Tool", Exe, "--one")!;

            await Open(app.Id);
            await Open(app.Id);

            _launcher.Asked.Should().Equal($"start {Exe} --one", $"start {Exe} --one");
            Listed().Single()!["running"]!.GetValue<bool>().Should().BeFalse();
        }

        [Fact]
        public async Task APage_OpensInTheBrowser()
        {
            await Open(_apps.Add("Page", "https://example.com/a")!.Id);

            _links.Opened.Should().Equal(new Uri("https://example.com/a"));
            _launcher.Asked.Should().BeEmpty();
        }

        [Theory]
        [InlineData(Exe)]
        [InlineData("https://example.com/")]
        [InlineData("nope")]
        public async Task OnlyAnIdOfTheList_IsOpened(string value)
        {
            _apps.Add("OBS", FakeAppLauncher.Obs);

            (await Open(value)).Code.Should().Be(ActionErrorCode.Failed);

            _launcher.Asked.Should().BeEmpty();
            _links.Opened.Should().BeEmpty();
        }

        [Fact]
        public async Task ARemovedApp_IsNotStarted()
        {
            var app = _apps.Add("OBS", FakeAppLauncher.Obs)!;
            _apps.Remove(app.Id);

            (await Open(app.Id)).Ok.Should().BeFalse();
            _launcher.Asked.Should().BeEmpty();
        }

        [Fact]
        public async Task WhenItCantStart_TheAppAndTheReasonAreSaid()
        {
            _launcher.Problem = new PlatformException("It is not on the PC any more");

            (await Open(_apps.Add("OBS", FakeAppLauncher.Obs)!.Id)).Error.Should().Be("OBS: It is not on the PC any more");
        }

        [Fact]
        public void TheList_HasNamesIconsAndWhatRuns_ButNoPaths()
        {
            _apps.Add("OBS", FakeAppLauncher.Obs);
            _apps.Add("Page", "https://example.com/secret");
            _launcher.SetRunning(FakeAppLauncher.Obs, true);

            var list = Listed();

            list.Select(a => (a!["name"]!.GetValue<string>(), a["kind"]!.GetValue<string>(), a["running"]!.GetValue<bool>()))
                .Should().Equal(("OBS", "app", true), ("Page", "web", false));
            _icons.Get(list[0]!["icon"]!.GetValue<string>())!.ContentType.Should().Be("image/png");
            list[1]!["icon"].Should().BeNull();
            list.ToJsonString().Should().NotContain("AppsFolder").And.NotContain("secret");
        }

        /// <summary>The start of a PNG of this size: what is checked of it.</summary>
        private static byte[] Png(byte width = 192, byte height = 192) =>
            [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, (byte)'I', (byte)'H', (byte)'D', (byte)'R', 0, 0, 0, width, 0, 0, 0, height, 8, 6, 0, 0, 0];

        [Theory]
        [InlineData(FakeAppLauncher.CalculatorId)]
        [InlineData("https://example.com/")]
        public void APictureOfTheUser_StandsForTheIcon_UntilItIsCleared(string target)
        {
            var app = _apps.Add("App", target)!;
            var usual = _icons.IdOf(app);

            _icons.SetOwn(app.Id, Png());

            var own = _icons.IdOf(app)!;
            own.Should().NotBe(usual);
            _icons.HasOwn(app.Id).Should().BeTrue();
            _icons.Get(own)!.Bytes.Should().Equal(Png());
            new AppIcons(_launcher, Path.Combine(_folder, "app-icons")).Get(own).Should().BeNull("another server has other ids");
            new AppIcons(_launcher, Path.Combine(_folder, "app-icons")).HasOwn(app.Id).Should().BeTrue("it is there after a restart");

            _icons.ClearOwn(app.Id);
            _icons.IdOf(app).Should().Be(usual);
            _icons.HasOwn(app.Id).Should().BeFalse();
        }

        [Fact]
        public void OnlyASmallPng_IsAnIcon_AndOnlyForAnIdThatNamesNoOtherFile()
        {
            AppIcons.IsIcon(Png()).Should().BeTrue();
            AppIcons.IsIcon(Png(width: 0)).Should().BeFalse();
            AppIcons.IsIcon([.. Png()[..18], 9, 0, .. Png()[20..]]).Should().BeFalse("2304 px wide");
            AppIcons.IsIcon("<svg></svg> and more than twenty four bytes"u8).Should().BeFalse();
            AppIcons.IsIcon([]).Should().BeFalse();

            FluentActions.Invoking(() => _icons.SetOwn(@"..\settings", Png())).Should().Throw<ArgumentException>();
            _icons.HasOwn(@"..\settings").Should().BeFalse();
        }

        [Fact]
        public void AnIcon_IsForgottenWithItsApp()
        {
            var app = _apps.Add("OBS", FakeAppLauncher.Obs)!;
            var icon = Listed().Single()!["icon"]!.GetValue<string>();

            _apps.Remove(app.Id);
            Listed().Should().BeEmpty();

            _icons.Get(icon).Should().BeNull();
        }
    }
}
