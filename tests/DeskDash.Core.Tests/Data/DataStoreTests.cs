using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Data
{
    public class DataStoreTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly List<IReadOnlyCollection<string>> _events = [];
        private readonly DataStore _store;

        public DataStoreTests()
        {
            _store = new DataStore(_time, new Dictionary<string, Threshold>
            {
                ["cpu.usage"] = new(Warning: 80, Critical: 95),
            });
            _store.Register(
            [
                new("cpu.usage", DataValueType.Number, "CPU", "%", Precision: 1),
                new("audio.volume", DataValueType.Number, "Volume", "%", Precision: 0),
                new("audio.muted", DataValueType.Bool, "Muted"),
                new("audio.device", DataValueType.Object, "Device"),
                new("audio.devices", DataValueType.List, "Devices"),
                new("gpu.0.name", DataValueType.String, "GPU name"),
            ]);
            _store.Changed += keys => _events.Add(keys);
        }

        private IReadOnlyCollection<string> Publish(string key, JsonNode? value) =>
            _store.Publish([new KeyValuePair<string, JsonNode?>(key, value)]);

        // ---------- registration ----------

        [Fact]
        public void Register_NewKeysStartEmpty()
        {
            _store.Get("cpu.usage").Should().Be(DataValue.Empty);
            _store.Get("not.registered").Should().BeNull();
        }

        [Fact]
        public void Register_RejectsDuplicateInvalidAndLeafPrefixClashes()
        {
            var duplicate = () => _store.Register([new("cpu.usage", DataValueType.Number, "again")]);
            var invalid = () => _store.Register([new("CPU", DataValueType.Number, "bad")]);
            var leafUnderLeaf = () => _store.Register([new("audio.device.name", DataValueType.String, "clash")]);
            var prefixOfLeaf = () => _store.Register([new("gpu.0", DataValueType.String, "clash")]);

            duplicate.Should().Throw<InvalidOperationException>().WithMessage("*already registered*");
            invalid.Should().Throw<ArgumentException>();
            leafUnderLeaf.Should().Throw<InvalidOperationException>().WithMessage("*leaf or a prefix*");
            prefixOfLeaf.Should().Throw<InvalidOperationException>().WithMessage("*leaf or a prefix*");
        }

        [Fact]
        public void Publish_UnregisteredKey_Throws()
        {
            var act = () => Publish("nope.key", 1);

            act.Should().Throw<InvalidOperationException>().WithMessage("*not registered*");
        }

        // ---------- values and change detection ----------

        [Fact]
        public void Publish_StoresValueAndTimestamp()
        {
            Publish("cpu.usage", 42.0).Should().Equal("cpu.usage");

            var value = _store.Get("cpu.usage")!;
            value.Value!.GetValue<double>().Should().Be(42.0);
            value.Timestamp.Should().Be(_time.Now);
            value.Stale.Should().BeFalse();
        }

        [Fact]
        public void Publish_RoundsNumbersToPrecision()
        {
            Publish("cpu.usage", 42.36);
            Publish("audio.volume", 39.5);

            _store.Get("cpu.usage")!.Value!.GetValue<double>().Should().Be(42.4);
            _store.Get("audio.volume")!.Value!.GetValue<double>().Should().Be(40);
        }

        [Fact]
        public void Publish_ChangeBelowPrecision_IsNotAChange()
        {
            Publish("cpu.usage", 42.31);
            _time.Advance(TimeSpan.FromSeconds(1));

            Publish("cpu.usage", 42.34).Should().BeEmpty();
            _store.Get("cpu.usage")!.Timestamp.Should().Be(_time.Now - TimeSpan.FromSeconds(1));
        }

        [Fact]
        public void Publish_IntegerAndDoubleWithSameValue_AreEqual()
        {
            Publish("audio.volume", 40);

            Publish("audio.volume", 40.0).Should().BeEmpty();
        }

        [Fact]
        public void Publish_ObjectsAreComparedByContent_NotReference()
        {
            Publish("audio.device", new JsonObject { ["id"] = "a", ["name"] = "Speakers" });

            Publish("audio.device", new JsonObject { ["id"] = "a", ["name"] = "Speakers" }).Should().BeEmpty();
            Publish("audio.device", new JsonObject { ["id"] = "b", ["name"] = "Headphones" }).Should().Equal("audio.device");
        }

        [Fact]
        public void Publish_ListsAreComparedByContentAndOrder()
        {
            JsonArray List(params string[] ids) => new([.. ids.Select(id => (JsonNode)new JsonObject { ["id"] = id })]);

            Publish("audio.devices", List("a", "b"));

            Publish("audio.devices", List("a", "b")).Should().BeEmpty();
            Publish("audio.devices", List("b", "a")).Should().Equal("audio.devices");
            Publish("audio.devices", List("b")).Should().Equal("audio.devices");
        }

        [Fact]
        public void Publish_StoresACopy_LaterChangesToTheCallersObjectDoNotLeakIn()
        {
            var device = new JsonObject { ["id"] = "a" };
            Publish("audio.device", device);

            device["id"] = "changed";

            _store.Get("audio.device")!.Value!["id"]!.GetValue<string>().Should().Be("a");
        }

        [Fact]
        public void Publish_NullIsAValue_FirstNullCountsAsChange()
        {
            Publish("gpu.0.name", null).Should().Equal("gpu.0.name");
            _store.Get("gpu.0.name")!.Timestamp.Should().NotBeNull();

            Publish("gpu.0.name", null).Should().BeEmpty();
            Publish("gpu.0.name", "RTX").Should().Equal("gpu.0.name");
            Publish("gpu.0.name", null).Should().Equal("gpu.0.name");
        }

        [Fact]
        public void Publish_BoolsAndStrings()
        {
            Publish("audio.muted", false);
            Publish("audio.muted", false).Should().BeEmpty();
            Publish("audio.muted", true).Should().Equal("audio.muted");
            _store.Get("audio.muted")!.Value!.GetValue<bool>().Should().BeTrue();
        }

        [Fact]
        public void Publish_RaisesOneEventWithAllChangedKeys()
        {
            Publish("audio.muted", false);
            _events.Clear();

            _store.Publish(new Dictionary<string, JsonNode?>
            {
                ["cpu.usage"] = 10,
                ["audio.volume"] = 20,
                ["audio.muted"] = false, // unchanged
            });

            _events.Should().ContainSingle().Which.Should().BeEquivalentTo(["cpu.usage", "audio.volume"]);
        }

        [Fact]
        public void Publish_NothingChanged_RaisesNoEvent()
        {
            Publish("cpu.usage", 10);
            _events.Clear();

            Publish("cpu.usage", 10);

            _events.Should().BeEmpty();
        }

        // ---------- thresholds ----------

        [Theory]
        [InlineData(50, DataStatus.Normal)]
        [InlineData(79.9, DataStatus.Normal)]
        [InlineData(80, DataStatus.Warning)]
        [InlineData(94.9, DataStatus.Warning)]
        [InlineData(95, DataStatus.Critical)]
        [InlineData(100, DataStatus.Critical)]
        public void Status_FollowsThresholds(double value, DataStatus expected)
        {
            Publish("cpu.usage", value);

            _store.Get("cpu.usage")!.Status.Should().Be(expected);
        }

        [Fact]
        public void Status_UsesRoundedValue()
        {
            Publish("cpu.usage", 79.96); // rounds to 80.0

            _store.Get("cpu.usage")!.Status.Should().Be(DataStatus.Warning);
        }

        [Fact]
        public void Status_IsNullWithoutThresholdsOrValue()
        {
            Publish("audio.volume", 99);
            Publish("cpu.usage", null);

            _store.Get("audio.volume")!.Status.Should().BeNull();
            _store.Get("cpu.usage")!.Status.Should().BeNull();
        }

        // ---------- stale ----------

        [Fact]
        public void MarkStale_KeepsValueAndRaisesEvent()
        {
            Publish("cpu.usage", 42);
            _events.Clear();

            _store.MarkStale(["cpu.usage"]);

            var value = _store.Get("cpu.usage")!;
            value.Stale.Should().BeTrue();
            value.Value!.GetValue<double>().Should().Be(42);
            _events.Should().ContainSingle().Which.Should().Equal("cpu.usage");
        }

        [Fact]
        public void MarkStale_SkipsKeysWithoutValueOrAlreadyStale()
        {
            Publish("cpu.usage", 42);
            _store.MarkStale(["cpu.usage"]);
            _events.Clear();

            _store.MarkStale(["cpu.usage", "audio.volume", "unknown.key"]);

            _events.Should().BeEmpty();
            _store.Get("audio.volume")!.Stale.Should().BeFalse();
        }

        [Fact]
        public void Publish_SameValueAfterStale_ClearsStale()
        {
            Publish("cpu.usage", 42);
            _store.MarkStale(["cpu.usage"]);

            Publish("cpu.usage", 42).Should().Equal("cpu.usage");

            _store.Get("cpu.usage")!.Stale.Should().BeFalse();
        }

        // ---------- snapshot ----------

        [Fact]
        public void Snapshot_ReturnsRegisteredKeysMatchingPatterns_IncludingEmptyOnes()
        {
            Publish("audio.volume", 30);

            var snapshot = _store.Snapshot(["audio.*", "cpu.usage", "nothing.*"]);

            snapshot.Keys.Should().BeEquivalentTo(["audio.volume", "audio.muted", "audio.device", "audio.devices", "cpu.usage"]);
            snapshot["audio.volume"].Value!.GetValue<double>().Should().Be(30);
            snapshot["cpu.usage"].Should().Be(DataValue.Empty);
        }

        [Fact]
        public void Snapshot_Star_ReturnsEverything()
        {
            _store.Snapshot(["*"]).Should().HaveCount(_store.Keys.Count);
        }

        // ---------- concurrency ----------

        [Fact]
        public async Task PublishAndRead_FromManyThreads_DoNotCorruptState()
        {
            var writers = Enumerable.Range(0, 8).Select(i => Task.Run(() =>
            {
                for (var n = 0; n < 500; n++)
                {
                    Publish("cpu.usage", (i * 1000) + n);
                    _store.Snapshot(["*"]);
                }
            }));

            await Task.WhenAll(writers);

            _store.Get("cpu.usage")!.Value.Should().NotBeNull();
        }

        // ---------- thresholds changed while running ----------

        [Fact]
        public void SetThresholds_GivesCurrentValuesTheirNewStatus_AndReportsThem()
        {
            Publish("cpu.usage", 85.0);
            Publish("audio.volume", 40);
            _store.Get("cpu.usage")!.Status.Should().Be(DataStatus.Warning);
            _events.Clear();

            _store.SetThresholds(new Dictionary<string, Threshold>
            {
                ["cpu.usage"] = new(Warning: 90, Critical: 99),
                ["audio.volume"] = new(Warning: 30, Critical: 50),
            });

            _store.Get("cpu.usage")!.Status.Should().Be(DataStatus.Normal);
            _store.Get("audio.volume")!.Status.Should().Be(DataStatus.Warning);
            _events.Should().ContainSingle().Which.Should().BeEquivalentTo(["cpu.usage", "audio.volume"]);
            _store.Thresholds.Keys.Should().BeEquivalentTo(["cpu.usage", "audio.volume"]);
        }

        [Fact]
        public void SetThresholds_WithoutStatusChanges_ReportsNothing()
        {
            Publish("cpu.usage", 50.0);
            _events.Clear();

            _store.SetThresholds(new Dictionary<string, Threshold> { ["cpu.usage"] = new(Warning: 70, Critical: 90) });

            _events.Should().BeEmpty();
            _store.Get("cpu.usage")!.Status.Should().Be(DataStatus.Normal);
        }

        [Fact]
        public void SetThresholds_AppliesToNextValuesToo_AndRemovedThresholdsMeanNoStatus()
        {
            Publish("cpu.usage", 50.0);

            _store.SetThresholds(new Dictionary<string, Threshold>());
            Publish("cpu.usage", 99.0);

            _store.Get("cpu.usage")!.Status.Should().BeNull();
        }
    }
}
