using System.Text.Json.Nodes;
using DeskDash.Core.Channels;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>What is the channels' own, with their list; the rest is the shared base's (WeatherProviderTests).</summary>
    public sealed class ChannelProviderTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ManualTimeProvider _time = new();
        private readonly FakeChannelSource _source;
        private readonly FakeChannelSource _twitch;
        private readonly ChannelList _list;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly ChannelProvider _channels;

        public ChannelProviderTests()
        {
            _source = new FakeChannelSource(_time);
            _twitch = new FakeChannelSource(_time, FakeChannelSource.Twitch);
            _list = List();
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _channels = new ChannelProvider([_source, _twitch], _list, _store, _demand, _time, NullLogger<ChannelProvider>.Instance);
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private ChannelList List() => new(Path.Combine(_folder, "channels.json"), NullLogger<ChannelList>.Instance);

        private Channel Add(string name) => _list.Add("youtube", new FoundChannel($"UC{name}", name))!;

        private Task<bool> Refresh() => _channels.RefreshAsync(TestContext.Current.CancellationToken);

        [Fact]
        public void TheList_KeepsAChannelOnce_AndReadsItBack()
        {
            var one = Add("one");
            _list.Add("youtube", new FoundChannel("UCone", "Renamed")).Should().Be(one);
            List().All().Should().Equal(one);
            ChannelList.TryParseKey(one.Key, out var id).Should().BeTrue();
            id.Should().Be(one.Id);
            Channel.IdOf("twitch", "UCone").Should().NotBe(one.Id);
            var live = _list.Add("twitch", new FoundChannel("12", "live"))!;
            live.Key.Should().Be($"twitch.{live.Id}.stats");
            ChannelList.TryParseKey(live.Key, out id).Should().BeTrue();
            id.Should().Be(live.Id);
            ChannelList.TryParseKey("channel.stats", out _).Should().BeFalse();
        }

        [Fact]
        public async Task AllAreAskedForInOneRequest_AndOneThatIsGoneKeepsNoneBack()
        {
            var (one, two, gone) = (Add("one"), Add("two"), Add("gone"));
            _source.Fixed = id => id == "UCgone" ? null : new ChannelReport(id[2..], new Uri($"https://example.com/{id}"), id == "UCtwo" ? null : 123_000, 4_567_890, 12);
            _demand.Subscribe("phone", [one.Key, two.Key, gone.Key, "channel.000000000000.stats"]);

            await Refresh();

            _source.Requests.Should().Be(1);
            string Expected(string name, string followers) =>
                $$"""{"at":{{_time.Now.ToUnixTimeSeconds()}},"service":"youtube","name":"{{name}}","link":"https://example.com/UC{{name}}","followers":{{followers}},"views":4567890,"videos":12}""";
            _store.Get(one.Key)!.Value!.ToJsonString().Should().Be(Expected("one", "123000"));
            _store.Get(two.Key)!.Value!.ToJsonString().Should().Be(Expected("two", "null"));
            _store.Get(gone.Key)!.Value.Should().BeNull();
            _store.Get("channel.000000000000.stats")!.Value.Should().BeNull();
        }

        [Fact]
        public async Task EachServiceIsAskedForItsOwn_AndOneThatFailsKeepsNothingOfTheOtherBack()
        {
            var (one, live) = (Add("one"), _list.Add("twitch", new FoundChannel("12live", "live"))!);
            var unknown = _list.Add("other", new FoundChannel("1", "x"))!;
            _source.Fixed = _ => throw new ChannelException("No key.");
            _demand.Subscribe("phone", [one.Key, live.Key, $"channel.{live.Id}.stats", unknown.Key]);

            await Refresh();

            (_source.Requests, _twitch.Requests).Should().Be((1, 1));
            _store.Get(one.Key)!.Value.Should().BeNull();
            _store.Get(unknown.Key)!.Value.Should().BeNull();
            var value = _store.Get(live.Key)!.Value!;
            (value["service"]!.GetValue<string>(), value["name"]!.GetValue<string>(), value["views"]).Should().Be(("twitch", "live", null));
        }

        [Fact]
        public async Task WithANewKey_ThoseThatFailedAreTriedAtOnce()
        {
            var one = Add("one");
            _source.Fixed = _ => throw new ChannelException("No key.");
            _demand.Subscribe("phone", [one.Key]);
            await Refresh();
            _source.Fixed = null;
            await Refresh();
            _source.Requests.Should().Be(1, "it waits after a failure");

            _channels.RetryFailed();
            await Refresh();
            _store.Get(one.Key)!.Value.Should().NotBeNull();

            _channels.RetryFailed();
            await Refresh();
            _source.Requests.Should().Be(2, "one that has its value waits for its time");
        }
    }
}
