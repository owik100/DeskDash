using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>What is the feeds' own; following, retries and the most at once are the shared base's (WeatherProviderTests).</summary>
    public sealed class FeedProviderTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ManualTimeProvider _time = new();
        private readonly FakeFeedSource _source;
        private readonly FeedList _list;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly FeedProvider _feeds;

        public FeedProviderTests()
        {
            _source = new FakeFeedSource(_time);
            _list = new FeedList(Path.Combine(_folder, "feeds.json"), NullLogger<FeedList>.Instance);
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _feeds = new FeedProvider(_source, _list, _store, _demand, _time, NullLogger<FeedProvider>.Instance);
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private Task<bool> Refresh() => _feeds.RefreshAsync(TestContext.Current.CancellationToken);

        [Fact]
        public async Task ItsItems_ArePublished_WithoutTheAddressOfTheFeed()
        {
            var feed = _list.Add(new Uri("https://example.com/feed?token=secret"), "Example")!;
            _source.Fixed = address => new FeedReport(address.Host,
                [new("First", new Uri("https://example.com/1"), _time.Now.AddHours(-1)), new("Second", null, null)]);
            _demand.Subscribe("phone", [feed.Key]);

            await Refresh();

            var at = _time.Now.ToUnixTimeSeconds();
            var expected = JsonNode.Parse($$"""
                { "at": {{at}}, "title": "example.com", "items": [
                  { "title": "First", "link": "https://example.com/1", "at": {{at - 3600}} },
                  { "title": "Second", "link": null, "at": null } ] }
                """);
            var json = _store.Get(feed.Key)!.Value!.ToJsonString();
            JsonNode.DeepEquals(JsonNode.Parse(json), expected).Should().BeTrue(json);
        }

        [Fact]
        public async Task AFeedNotInTheList_HasNoItems_UntilItIsAdded()
        {
            var address = new Uri("https://example.com/feed");
            var key = _list.Add(address, "Example")!.Key;
            _list.Remove(_list.All().Single().Id);
            _demand.Subscribe("phone", [key]);

            await Refresh();
            _store.Get(key)!.Value.Should().BeNull();
            _source.Requests.Should().Be(0);

            _list.Add(address, "Example");
            _time.Advance(FeedProvider.FirstRetry);
            await Refresh();
            _store.Get(key)!.Value.Should().NotBeNull();
        }

        [Fact]
        public async Task ItIsReadEvery15Minutes_AndYesterdaysHeadlinesStayWithoutAnAnswer()
        {
            var key = _list.Add(new Uri("https://example.com/feed"), "Example")!.Key;
            _demand.Subscribe("phone", [key]);
            await Refresh();
            _time.Advance(FeedProvider.Interval);
            await Refresh();
            _source.Requests.Should().Be(2);

            _source.Fixed = _ => throw new FeedException("No internet.");
            _time.Advance(FeedProvider.MaxAge);
            await Refresh();
            _store.Get(key)!.Stale.Should().BeTrue();
            _store.Get(key)!.Value.Should().NotBeNull();

            _time.Advance(TimeSpan.FromSeconds(1));
            await Refresh();
            _store.Get(key)!.Value.Should().BeNull();
        }
    }
}
