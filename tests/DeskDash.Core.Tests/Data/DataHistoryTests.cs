using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Data
{
    public class DataHistoryTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly DataStore _store;
        private readonly DataHistory _history = new();

        public DataHistoryTests()
        {
            _store = new DataStore(_time);
            _store.Register(
            [
                new("cpu.usage", DataValueType.Number, "CPU", "%", Precision: 0),
                new("gpu.0.name", DataValueType.String, "GPU name"),
            ]);
        }

        private void Publish(string key, JsonNode? value) => _store.Publish([new KeyValuePair<string, JsonNode?>(key, value)]);

        private void SampleSeconds(int seconds)
        {
            for (var i = 0; i < seconds; i++)
            {
                _history.Sample(_store, _time.Now);
                _time.Advance(TimeSpan.FromSeconds(1));
            }
        }

        [Fact]
        public void ASteadyValue_GetsAReadingEverySecond()
        {
            Publish("cpu.usage", 12.4);

            SampleSeconds(3);

            var start = _time.Now.ToUnixTimeSeconds() - 3;
            _history.Get("cpu.usage").Should().Equal(new HistoryReading(start, 12), new HistoryReading(start + 1, 12), new HistoryReading(start + 2, 12));
        }

        [Fact]
        public void OnlyNumbers_AndNothingWhileStaleOrMissing()
        {
            SampleSeconds(1);
            Publish("cpu.usage", 50);
            Publish("gpu.0.name", "RTX");
            SampleSeconds(1);
            _store.MarkStale(["cpu.usage"]);
            SampleSeconds(1);

            _history.Get("cpu.usage").Select(r => r.Value).Should().Equal(50);
            _history.Get("gpu.0.name").Should().BeEmpty();
            _history.Get("nothing").Should().BeEmpty();
        }

        [Fact]
        public void KeepsTheLastSeventySeconds_OneReadingASecond()
        {
            Publish("cpu.usage", 1);
            SampleSeconds(100);
            _history.Sample(_store, _time.Now - TimeSpan.FromMilliseconds(400)); // the same second again

            var readings = _history.Get("cpu.usage");
            readings.Should().HaveCount((int)DataHistory.Length.TotalSeconds);
            readings.Select(r => r.Second).Should().OnlyHaveUniqueItems().And.BeInAscendingOrder();
        }

        [Fact]
        public void WhenTheClockGoesBack_TheReadingsAfterIt_AreDropped()
        {
            Publish("cpu.usage", 1);
            SampleSeconds(5);
            var back = _time.Now - TimeSpan.FromHours(1);

            Publish("cpu.usage", 2);
            _history.Sample(_store, back);
            _history.Sample(_store, back + TimeSpan.FromSeconds(1));

            _history.Get("cpu.usage").Should().Equal(
                new HistoryReading(back.ToUnixTimeSeconds(), 2), new HistoryReading(back.ToUnixTimeSeconds() + 1, 2));
        }

        [Fact]
        public void WhenTheClockGoesForward_TheOldReadingsGo()
        {
            Publish("cpu.usage", 1);
            SampleSeconds(5);
            var ahead = _time.Now + TimeSpan.FromHours(1);

            _history.Sample(_store, ahead);

            _history.Get("cpu.usage").Should().Equal(new HistoryReading(ahead.ToUnixTimeSeconds(), 1));
        }
    }
}
