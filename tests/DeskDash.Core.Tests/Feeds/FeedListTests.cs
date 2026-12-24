using DeskDash.Core.Data;
using DeskDash.Core.Feeds;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Feeds
{
    public sealed class FeedListTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "feeds.json");

        private FeedList List() => new(File, NullLogger<FeedList>.Instance);

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Fact]
        public void AFeedAdded_IsThereAfterARestart_UnderAKeyWithoutItsAddress()
        {
            var feed = List().Add(new Uri("https://example.com/feed?token=secret"), "Example")!;

            List().All().Should().Equal(feed);
            List().Find(feed.Id).Should().Be(feed);
            (feed.Name, feed.Url).Should().Be(("Example", "https://example.com/feed?token=secret"));
            DataKeys.IsValidKey(feed.Key).Should().BeTrue();
            feed.Key.Should().NotContain("example").And.NotContain("secret");
            FeedList.TryParseKey(feed.Key, out var id).Should().BeTrue();
            id.Should().Be(feed.Id);
        }

        [Fact]
        public void TheSameAddress_IsOneFeed_WithTheSameKeyWhenAddedAgain()
        {
            var list = List();
            var first = list.Add(new Uri("https://example.com/feed"), "Example")!;
            list.Add(new Uri("https://EXAMPLE.com/feed"), "Another name").Should().Be(first);
            list.Add(new Uri("https://example.com/other"), "Other")!.Id.Should().NotBe(first.Id);
            list.All().Should().HaveCount(2);

            list.Remove(first.Id).Should().BeTrue();
            list.Remove(first.Id).Should().BeFalse();
            list.Find(first.Id).Should().BeNull();
            list.Add(new Uri("https://example.com/feed"), "Example")!.Key.Should().Be(first.Key);
        }

        [Fact]
        public void PastTheMost_NothingIsAdded()
        {
            var list = List();
            for (var i = 0; i < FeedList.Max; i++)
            {
                list.Add(new Uri($"https://example.com/{i}"), "x").Should().NotBeNull();
            }

            list.Add(new Uri("https://example.com/more"), "x").Should().BeNull();
            list.Add(new Uri("https://example.com/0"), "x").Should().NotBeNull("it is there already");
        }

        [Theory]
        [InlineData("{ not json")]
        [InlineData("""{ "feeds": [ { "id": "short", "name": "x", "url": "https://example.com" } ] }""")]
        [InlineData("""{ "feeds": [ { "id": "1f0a22b3c4d5", "name": "x", "url": "nowhere" } ] }""")]
        [InlineData("""{ "feeds": [ null ] }""")]
        public void AFileThatCantBeRead_IsLeftAsItIs(string text)
        {
            Directory.CreateDirectory(_folder);
            System.IO.File.WriteAllText(File, text);
            var list = List();

            list.All().Should().BeEmpty();
            var add = () => list.Add(new Uri("https://example.com"), "x");
            add.Should().Throw<InvalidDataException>();
            System.IO.File.ReadAllText(File).Should().Be(text);
        }

        [Theory]
        [InlineData("feed.1f0a22b3c4d5")]
        [InlineData("feed.*")]
        [InlineData("feed.1F0A22B3C4D5.items")]
        [InlineData("feed.1f0a22b3c4d.items")]
        [InlineData("feed.1f0a22b3c4d5.items.x")]
        [InlineData("cpu.usage")]
        public void OtherKeys_AreNoFeeds(string key) => FeedList.TryParseKey(key, out _).Should().BeFalse();
    }
}
