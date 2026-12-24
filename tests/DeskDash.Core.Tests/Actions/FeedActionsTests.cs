using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    /// <summary>feed.open through the dispatcher, with a feed read by the provider; nothing is opened for real.</summary>
    public sealed class FeedActionsTests : IDisposable
    {
        private const string Article = "https://example.com/1?a=1&b=2";

        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ManualTimeProvider _time = new();
        private readonly FakeLinkOpener _opener = new();
        private readonly FakeFeedSource _source;
        private readonly FeedList _list;
        private readonly FeedProvider _provider;
        private readonly ActionDispatcher _dispatcher;

        public FeedActionsTests()
        {
            _source = new FakeFeedSource(_time) { Fixed = _ => new FeedReport("News", [new("One", new Uri(Article), null), new("No link", null, null)]) };
            _list = new FeedList(Path.Combine(_folder, "feeds.json"), NullLogger<FeedList>.Instance);
            var store = new DataStore(_time);
            var demand = new DemandTracker(_time);
            _provider = new FeedProvider(_source, _list, store, demand, _time, NullLogger<FeedProvider>.Instance);
            demand.Subscribe("phone", [_list.Add(new Uri("https://example.com/feed"), "News")!.Key]);
            _dispatcher = new ActionDispatcher([new OpenArticleAction(_list, store, _opener)], new FakePlatformCapabilities());
        }

        public void Dispose() => Directory.Delete(_folder, recursive: true);

        private Task<ActionOutcome> Open(string link) =>
            _dispatcher.ExecuteAsync("feed.open", JsonSerializer.SerializeToElement(new { value = link }), TestContext.Current.CancellationToken).AsTask();

        [Fact]
        public async Task AnArticleOfAFeed_IsOpened()
        {
            await _provider.RefreshAsync(TestContext.Current.CancellationToken);

            (await Open(Article)).Ok.Should().BeTrue();

            _opener.Opened.Should().Equal(new Uri(Article));
        }

        [Theory]
        [InlineData("https://evil.example/")]
        [InlineData("https://example.com/feed")]
        [InlineData("https://example.com/1?a=1&b=2#x")]
        [InlineData("file:///c:/windows/system32/calc.exe")]
        [InlineData("calc.exe")]
        public async Task AnythingElse_IsNot(string link)
        {
            await _provider.RefreshAsync(TestContext.Current.CancellationToken);

            var outcome = await Open(link);

            (outcome.Ok, outcome.Code).Should().Be((false, ActionErrorCode.Failed));
            _opener.Opened.Should().BeEmpty();
        }

        [Fact]
        public async Task AnArticleOfAFeedNotRead_OrRemoved_IsNot()
        {
            (await Open(Article)).Ok.Should().BeFalse("nothing was read yet");

            await _provider.RefreshAsync(TestContext.Current.CancellationToken);
            _list.Remove(_list.All().Single().Id);

            (await Open(Article)).Ok.Should().BeFalse();
            _opener.Opened.Should().BeEmpty();
        }

        [Fact]
        public async Task WithoutABrowser_TheReasonIsSaid()
        {
            await _provider.RefreshAsync(TestContext.Current.CancellationToken);
            _opener.Problem = new PlatformException("No browser");

            (await Open(Article)).Error.Should().Be("No browser");
        }
    }
}
