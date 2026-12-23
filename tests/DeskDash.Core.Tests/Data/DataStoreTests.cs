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
            _store = new DataStore(_time);
            _store.SetWidgetLevels(Levels(("cpu.usage", new WidgetLevels(Cpu, Warning: 80, Critical: 95))));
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

        private const string Cpu = "pc/cpu";

        private IReadOnlyCollection<string> Publish(string key, JsonNode? value) =>
            _store.Publish([new KeyValuePair<string, JsonNode?>(key, value)]);

        /// <summary>The levels per key, as <see cref="DataStore.SetWidgetLevels"/> takes them.</summary>
        private static Dictionary<string, IReadOnlyList<WidgetLevels>> Levels(params (string Key, WidgetLevels Levels)[] widgets) =>
            widgets.GroupBy(w => w.Key).ToDictionary(g => g.Key, g => (IReadOnlyList<WidgetLevels>)[.. g.Select(w => w.Levels)]);

        /// <summary>The status of one widget of a key; null when the widget is normal (left out) or has none.</summary>
        private DataStatus? StatusOf(string key, string widget) =>
            _store.Get(key)!.Widgets is { } widgets && widgets.TryGetValue(widget, out var status) ? status : null;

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
        public void Unregister_TakesTheKeyOut_AndItCanComeBackEmpty()
        {
            Publish("cpu.usage", 50.0);
            var info = _store.GetInfo("cpu.usage")!;

            _store.Unregister(["cpu.usage", "not.there"]);

            _store.Get("cpu.usage").Should().BeNull();
            _store.GetInfo("cpu.usage").Should().BeNull();
            _store.Keys.Should().NotContain(info);
            _store.Register([info]);
            _store.Get("cpu.usage").Should().Be(DataValue.Empty);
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

        // ---------- widget statuses ----------

        [Theory]
        [InlineData(50, null)]
        [InlineData(79.9, null)]
        [InlineData(80, DataStatus.Warning)]
        [InlineData(94.9, DataStatus.Warning)]
        [InlineData(95, DataStatus.Critical)]
        [InlineData(100, DataStatus.Critical)]
        public void WidgetStatus_FollowsItsLevels_NormalIsLeftOut(double value, DataStatus? expected)
        {
            Publish("cpu.usage", value);

            StatusOf("cpu.usage", Cpu).Should().Be(expected);
            if (expected is null)
            {
                _store.Get("cpu.usage")!.Widgets.Should().BeNull();
            }
        }

        [Fact]
        public void WidgetStatus_UsesRoundedValue()
        {
            Publish("cpu.usage", 79.96); // rounds to 80.0

            StatusOf("cpu.usage", Cpu).Should().Be(DataStatus.Warning);
        }

        [Fact]
        public void WidgetStatus_EachWidgetOfAKeyHasItsOwnLevels()
        {
            _store.SetWidgetLevels(Levels(
                ("cpu.usage", new WidgetLevels("a/calm", Warning: 95, Critical: 99)),
                ("cpu.usage", new WidgetLevels("a/busy", Warning: 50, Critical: 80)),
                ("cpu.usage", new WidgetLevels("b/warn", Warning: 60, Critical: 90))));

            Publish("cpu.usage", 85.0);

            _store.Get("cpu.usage")!.Widgets.Should().BeEquivalentTo(new Dictionary<string, DataStatus>
            {
                ["a/busy"] = DataStatus.Critical,
                ["b/warn"] = DataStatus.Warning,
            });
        }

        [Theory]
        [InlineData(50, null)]
        [InlineData(70, DataStatus.Warning)]
        [InlineData(1000, DataStatus.Warning)]
        public void WidgetStatus_WarningOnly_NeverCritical(double value, DataStatus? expected)
        {
            _store.SetWidgetLevels(Levels(("cpu.usage", new WidgetLevels(Cpu, Warning: 70, Critical: null))));

            Publish("cpu.usage", value);

            StatusOf("cpu.usage", Cpu).Should().Be(expected);
        }

        [Theory]
        [InlineData(85, null)]
        [InlineData(90, DataStatus.Critical)]
        public void WidgetStatus_CriticalOnly_SkipsWarning(double value, DataStatus? expected)
        {
            _store.SetWidgetLevels(Levels(("cpu.usage", new WidgetLevels(Cpu, Warning: null, Critical: 90))));

            Publish("cpu.usage", value);

            StatusOf("cpu.usage", Cpu).Should().Be(expected);
        }

        [Fact]
        public void WidgetStatus_IsNullWithoutLevelsOrForValuesThatAreNotNumbers()
        {
            _store.SetWidgetLevels(Levels(
                ("cpu.usage", new WidgetLevels(Cpu, 80, 95)),
                ("gpu.0.name", new WidgetLevels("pc/gpu", 0, 0)),
                ("audio.muted", new WidgetLevels("pc/mute", 0, 0))));

            Publish("audio.volume", 99);
            Publish("cpu.usage", null);
            Publish("gpu.0.name", "RTX");
            Publish("audio.muted", true);

            _store.Get("audio.volume")!.Widgets.Should().BeNull();
            _store.Get("cpu.usage")!.Widgets.Should().BeNull();
            _store.Get("gpu.0.name")!.Widgets.Should().BeNull();
            _store.Get("audio.muted")!.Widgets.Should().BeNull();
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

        // ---------- widget levels changed while running ----------

        [Fact]
        public void SetWidgetLevels_GivesCurrentValuesTheirNewStatuses_AndReportsOnlyChangedKeys()
        {
            Publish("cpu.usage", 85.0);
            Publish("audio.volume", 40);
            Publish("gpu.0.name", "RTX");
            StatusOf("cpu.usage", Cpu).Should().Be(DataStatus.Warning);
            var stamp = _store.Get("cpu.usage")!.Timestamp;
            _events.Clear();
            _time.Advance(TimeSpan.FromSeconds(5));

            _store.SetWidgetLevels(Levels(
                ("cpu.usage", new WidgetLevels(Cpu, Warning: 90, Critical: 99)),
                ("audio.volume", new WidgetLevels("pc/volume", Warning: 30, Critical: 50))));

            _store.Get("cpu.usage")!.Widgets.Should().BeNull();
            StatusOf("audio.volume", "pc/volume").Should().Be(DataStatus.Warning);
            _events.Should().ContainSingle().Which.Should().BeEquivalentTo(["cpu.usage", "audio.volume"]);
            _store.Get("cpu.usage")!.Timestamp.Should().Be(stamp, "the value itself did not change");
        }

        [Fact]
        public void SetWidgetLevels_WithoutStatusChanges_ReportsNothing()
        {
            Publish("cpu.usage", 50.0);
            Publish("audio.volume", 99);
            _events.Clear();

            _store.SetWidgetLevels(Levels(("cpu.usage", new WidgetLevels(Cpu, Warning: 70, Critical: 90))));

            _events.Should().BeEmpty();
            _store.Get("cpu.usage")!.Widgets.Should().BeNull();
        }

        [Fact]
        public void SetWidgetLevels_SameStatusesInNewMaps_AreNotAChange()
        {
            Publish("cpu.usage", 85.0);
            _events.Clear();

            // Other levels, same outcome: the statuses are compared by content, not by the map they are in.
            _store.SetWidgetLevels(Levels(("cpu.usage", new WidgetLevels(Cpu, Warning: 81, Critical: 96))));
            Publish("cpu.usage", 85.0).Should().BeEmpty();

            _events.Should().BeEmpty();
            StatusOf("cpu.usage", Cpu).Should().Be(DataStatus.Warning);
        }

        [Fact]
        public void SetWidgetLevels_KeysWithoutAValueYet_AreNotReported()
        {
            _store.SetWidgetLevels(Levels(("audio.volume", new WidgetLevels("pc/volume", 0, 0))));

            _events.Should().BeEmpty();
            _store.Get("audio.volume").Should().Be(DataValue.Empty);
        }

        [Fact]
        public void SetWidgetLevels_AppliesToNextValuesToo_AndRemovedLevelsMeanNoStatus()
        {
            Publish("cpu.usage", 50.0);

            _store.SetWidgetLevels(new Dictionary<string, IReadOnlyList<WidgetLevels>>());
            Publish("cpu.usage", 99.0);

            _store.Get("cpu.usage")!.Widgets.Should().BeNull();
        }

        [Fact]
        public void SetWidgetLevels_KeepsACopy_LaterChangesToTheCallersListsDoNotLeakIn()
        {
            var list = new List<WidgetLevels> { new(Cpu, 90, 99) };
            _store.SetWidgetLevels(new Dictionary<string, IReadOnlyList<WidgetLevels>> { ["cpu.usage"] = list });

            list.Add(new WidgetLevels("pc/other", 10, 20));
            Publish("cpu.usage", 50.0);

            _store.Get("cpu.usage")!.Widgets.Should().BeNull();
        }

        [Fact]
        public void SameWidgets_ComparesByContent_NullAndEmptyAreTheSame()
        {
            var a = new Dictionary<string, DataStatus> { ["x/a"] = DataStatus.Warning };
            var b = new Dictionary<string, DataStatus> { ["x/a"] = DataStatus.Warning };
            var c = new Dictionary<string, DataStatus> { ["x/a"] = DataStatus.Critical };

            DataValue.SameWidgets(a, b).Should().BeTrue();
            DataValue.SameWidgets(a, c).Should().BeFalse();
            DataValue.SameWidgets(a, null).Should().BeFalse();
            DataValue.SameWidgets(null, new Dictionary<string, DataStatus>()).Should().BeTrue();
        }
    }
}
