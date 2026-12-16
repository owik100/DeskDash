using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Catalog;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class SystemMetricsProviderTests
    {
        private readonly FakeSystemMetricsSource _source = new(TimeProvider.System);

        private (SystemMetricsProvider Provider, DataStore Store) Create()
        {
            var provider = new SystemMetricsProvider(_source);
            var store = new DataStore(TimeProvider.System);
            store.Register(provider.Keys);
            return (provider, store);
        }

        [Fact]
        public void Keys_IncludeOneSetPerGpu()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5, [new GpuMetrics(0, "A", 1, 1), new GpuMetrics(1, "B", 1, 1)]);

            var keys = new SystemMetricsProvider(_source).Keys.Select(k => k.Key);

            keys.Should().Contain(["cpu.usage", "cpu.temp", "ram.usage", "ram.used", "ram.total"]);
            keys.Should().Contain(["gpu.0.name", "gpu.0.usage", "gpu.0.temp", "gpu.1.name", "gpu.1.usage", "gpu.1.temp"]);
            keys.Should().NotContain(k => k.StartsWith("gpu.2", StringComparison.Ordinal));
        }

        [Fact]
        public void GpuDescriptions_NameTheCard()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5, [new GpuMetrics(0, "NVIDIA GeForce RTX 4060", 1, 1), new GpuMetrics(1, " ", 1, 1)]);

            var keys = new SystemMetricsProvider(_source).Keys.ToDictionary(k => k.Key, k => k.Description);

            keys["gpu.0.usage"].Should().StartWith("Usage of GPU 0, NVIDIA GeForce RTX 4060:");
            keys["gpu.0.temp"].Should().Be("Temperature of GPU 0, NVIDIA GeForce RTX 4060");
            keys["gpu.1.temp"].Should().Be("Temperature of GPU 1");
        }

        [Fact]
        public void ACardWithoutASensor_HasThatKeyUnsupported()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "RTX", 1, 40),
                new GpuMetrics(1, "Intel UHD", 1, null, HasTemperature: false),
                new GpuMetrics(2, "Old", null, null, HasUsage: false, HasTemperature: false),
            ]);

            var keys = new SystemMetricsProvider(_source).Keys.ToDictionary(k => k.Key, k => k.Unsupported);

            keys["gpu.0.usage"].Should().BeNull();
            keys["gpu.0.temp"].Should().BeNull();
            keys["gpu.1.usage"].Should().BeNull();
            keys["gpu.1.temp"].Should().Be("GPU 1, Intel UHD has no temperature sensor DeskDash can read");
            keys["gpu.2.usage"].Should().Be("GPU 2, Old does not report its usage");
            keys["gpu.1.name"].Should().BeNull();
        }

        [Fact]
        public void Collect_PublishesAllValues()
        {
            _source.Fixed = new SystemMetrics(12.34, 55.55, 43, 1_000, 2_000, [new GpuMetrics(0, "RTX", 7.25, 41)]);
            var (provider, store) = Create();

            provider.Collect(store);

            Number(store, "cpu.usage").Should().Be(12, "whole percent: tenths only flicker on a dashboard");
            Number(store, "cpu.temp").Should().Be(56);
            Number(store, "ram.usage").Should().Be(43);
            Number(store, "ram.used").Should().Be(1_000);
            Number(store, "ram.total").Should().Be(2_000);
            store.Get("gpu.0.name")!.Value!.GetValue<string>().Should().Be("RTX");
            Number(store, "gpu.0.usage").Should().Be(7);
            Number(store, "gpu.0.temp").Should().Be(41);
        }

        [Fact]
        public void GpuMemory_KeysPerCard_UpToItsTotal_UnsupportedWithoutMemoryOfItsOwn()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "RTX", 1, 40, MemoryUsedBytes: 2, MemoryTotalBytes: 8, HasMemory: true),
                new GpuMetrics(1, "Intel UHD", 1, null, HasTemperature: false),
                new GpuMetrics(2, "RTX", 1, 40, NoMemoryReason: "does not report its video memory: the Windows memory counters are off"),
            ]);

            var keys = new SystemMetricsProvider(_source).Keys.ToDictionary(k => k.Key);
            keys["gpu.2.memory.usage"].Unsupported.Should().Be("GPU 2, RTX does not report its video memory: the Windows memory counters are off", "the platform knows why");

            keys["gpu.0.memory.usage"].Should().Match<DataKeyInfo>(k => k.Unit == "%" && k.Feature == PlatformFeature.GpuMemory && k.Unsupported == null);
            keys["gpu.0.memory.used"].Should().Match<DataKeyInfo>(k => k.Unit == "B" && k.MaxKey == "gpu.0.memory.total");
            keys["gpu.0.memory.total"].Should().Match<DataKeyInfo>(k => k.Unit == "B" && k.Constant);
            keys["gpu.0.memory.usage"].Description.Should().Contain("GPU 0, RTX");
            keys["gpu.1.memory.used"].Unsupported.Should().Be("GPU 1, Intel UHD has no video memory of its own DeskDash can read: an integrated GPU uses the computer's memory");
        }

        [Fact]
        public void GpuMemory_Values_UsageWithinZeroAndHundred()
        {
            const long Gb = 1024L * 1024 * 1024;
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "RTX", 1, 40, MemoryUsedBytes: 2 * Gb, MemoryTotalBytes: 8 * Gb, HasMemory: true),
                new GpuMetrics(1, "Odd", 1, 40, MemoryUsedBytes: 9 * Gb, MemoryTotalBytes: 8 * Gb, HasMemory: true),
                new GpuMetrics(2, "No counter now", 1, 40, MemoryUsedBytes: null, MemoryTotalBytes: 8 * Gb, HasMemory: true),
            ]);
            var (provider, store) = Create();

            provider.Collect(store);

            Number(store, "gpu.0.memory.usage").Should().Be(25);
            Number(store, "gpu.0.memory.used").Should().Be(2 * Gb);
            Number(store, "gpu.0.memory.total").Should().Be(8 * Gb);
            Number(store, "gpu.1.memory.usage").Should().Be(100, "a driver can count a little over the total");
            store.Get("gpu.2.memory.usage")!.Value.Should().BeNull();
            store.Get("gpu.2.memory.used")!.Value.Should().BeNull();
            Number(store, "gpu.2.memory.total").Should().Be(8 * Gb);
        }

        [Fact]
        public void CpuFan_InRpm_WithItsOwnFeature()
        {
            _source.Fixed = new SystemMetrics(10, 50, 40, 1, 2, [], CpuFan: 642);
            var (provider, store) = Create();

            provider.Keys.Single(k => k.Key == "cpu.fan").Should().Match<DataKeyInfo>(k =>
                k.Unit == "rpm" && k.Precision == 0 && k.Feature == PlatformFeature.CpuFan);
            provider.Collect(store);
            Number(store, "cpu.fan").Should().Be(642);
        }

        [Fact]
        public void CpuPower_InWatts_WithItsOwnFeature()
        {
            _source.Fixed = new SystemMetrics(10, 50, 40, 1, 2, [], CpuPower: 41.6);
            var (provider, store) = Create();

            provider.Keys.Single(k => k.Key == "cpu.power").Should().Match<DataKeyInfo>(k =>
                k.Unit == "W" && k.Precision == 0 && k.Feature == PlatformFeature.CpuPower);
            provider.Collect(store);
            Number(store, "cpu.power").Should().Be(42);

            _source.Fixed = _source.Fixed with { CpuPower = null };
            provider.Collect(store);
            store.Get("cpu.power")!.Value.Should().BeNull();
        }

        [Fact]
        public void GpuPowerAndFan_KeysPerCard_InWattsRpmAndPercent_UnsupportedWithoutTheirSensor()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "RTX 4070", 1, 40, PowerWatts: 180, HasPower: true, FanRpm: 1500, HasFanRpm: true, FanPercent: 45, HasFanPercent: true),
                new GpuMetrics(1, "RTX 4060", 1, 40, FanRpm: 0, HasFanRpm: true, FanPercent: 0, HasFanPercent: true),
            ]);

            var keys = new SystemMetricsProvider(_source).Keys.ToDictionary(k => k.Key);

            keys["gpu.0.power"].Should().Match<DataKeyInfo>(k => k.Unit == "W" && k.Precision == 0 && k.Feature == PlatformFeature.GpuPower && k.Unsupported == null);
            keys["gpu.0.fan.rpm"].Should().Match<DataKeyInfo>(k => k.Unit == "rpm" && k.Precision == 0 && k.Feature == PlatformFeature.GpuFan && k.Unsupported == null);
            keys["gpu.0.fan.percent"].Should().Match<DataKeyInfo>(k => k.Unit == "%" && k.Feature == PlatformFeature.GpuFan && k.Unsupported == null);
            keys["gpu.0.power"].Description.Should().Contain("GPU 0, RTX 4070");
            keys["gpu.1.power"].Unsupported.Should().Be("GPU 1, RTX 4060 does not report its power draw");
            keys["gpu.1.fan.rpm"].Unsupported.Should().BeNull();
        }

        [Fact]
        public void GpuFan_WithoutSensors_IsUnsupported_EachOnItsOwn()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "Intel UHD", 1, null, HasTemperature: false),
                new GpuMetrics(1, "Odd", 1, 40, FanPercent: 30, HasFanPercent: true),
            ]);

            var keys = new SystemMetricsProvider(_source).Keys.ToDictionary(k => k.Key);

            keys["gpu.0.fan.rpm"].Unsupported.Should().Be("GPU 0, Intel UHD has no fan speed DeskDash can read");
            keys["gpu.0.fan.percent"].Unsupported.Should().Be("GPU 0, Intel UHD does not report how fast its fan is set to run");
            keys["gpu.1.fan.rpm"].Unsupported.Should().NotBeNull();
            keys["gpu.1.fan.percent"].Unsupported.Should().BeNull();
        }

        [Fact]
        public void GpuPowerAndFan_Values_AStoppedFanIsZero_NotMissing()
        {
            _source.Fixed = new SystemMetrics(1, 2, 3, 4, 5,
            [
                new GpuMetrics(0, "RTX 4070", 1, 40, PowerWatts: 180.4, HasPower: true, FanRpm: 1500, HasFanRpm: true, FanPercent: 45, HasFanPercent: true),
                new GpuMetrics(1, "RTX 4060", 1, 40, FanRpm: 0, HasFanRpm: true, FanPercent: 0, HasFanPercent: true),
            ]);
            var (provider, store) = Create();

            provider.Collect(store);

            Number(store, "gpu.0.power").Should().Be(180);
            Number(store, "gpu.0.fan.rpm").Should().Be(1500);
            Number(store, "gpu.0.fan.percent").Should().Be(45);
            Number(store, "gpu.1.fan.rpm").Should().Be(0, "a card's fan stops when it is cool: that is a reading");
            store.Get("gpu.1.power")!.Value.Should().BeNull();
        }

        [Fact]
        public void Collect_UnavailableValuesArePublishedAsNull()
        {
            _source.Fixed = new SystemMetrics(10, null, 40, 1, 2, [new GpuMetrics(0, "iGPU", 3, null)]);
            var (provider, store) = Create();

            provider.Collect(store);

            store.Get("cpu.temp")!.Should().Match<DataValue>(v => v.Value == null && v.Timestamp != null);
            store.Get("gpu.0.temp")!.Value.Should().BeNull();
        }

        [Fact]
        public void Collect_GpuAddedAfterStartup_IsIgnored()
        {
            _source.Fixed = new SystemMetrics(1, 1, 1, 1, 1, [new GpuMetrics(0, "A", 1, 1)]);
            var (provider, store) = Create();
            _source.Fixed = _source.Fixed with { Gpus = [new GpuMetrics(0, "A", 1, 1), new GpuMetrics(1, "eGPU", 1, 1)] };

            var act = () => provider.Collect(store);

            act.Should().NotThrow();
            store.GetInfo("gpu.1.usage").Should().BeNull();
        }

        private static double Number(IDataStore store, string key) => store.Get(key)!.Value!.GetValue<double>();
    }

    public class AudioProviderTests
    {
        private readonly FakeAudioController _audio = new();
        private readonly AudioProvider _provider;
        private readonly DataStore _store = new(TimeProvider.System);

        public AudioProviderTests()
        {
            _provider = new AudioProvider(_audio);
            _store.Register(_provider.Keys);
        }

        [Fact]
        public void Collect_PublishesVolumeMuteAndDevices()
        {
            _audio.SetVolume(35);
            _audio.SetMute(true);

            _provider.Collect(_store);

            _store.Get("audio.volume")!.Value!.GetValue<double>().Should().Be(35);
            _store.Get("audio.muted")!.Value!.GetValue<bool>().Should().BeTrue();
            JsonNode.DeepEquals(_store.Get("audio.device")!.Value,
                    new JsonObject { ["id"] = "fake-speakers", ["name"] = "Speakers (Fake Audio)" })
                .Should().BeTrue();
            _store.Get("audio.devices")!.Value!.AsArray().Select(d => d!["id"]!.GetValue<string>())
                .Should().Equal("fake-speakers", "fake-headphones", "fake-hdmi");
        }

        [Fact]
        public void Collect_AfterSwitchingDevice_PublishesNewDefault()
        {
            _provider.Collect(_store);
            _audio.SetDefaultOutputDevice("fake-headphones");

            _provider.Collect(_store);

            _store.Get("audio.device")!.Value!["id"]!.GetValue<string>().Should().Be("fake-headphones");
        }

        [Fact]
        public void Collect_WithoutDefaultDevice_PublishesNulls()
        {
            _audio.RemoveDefaultDevice();

            _provider.Collect(_store);

            _store.Get("audio.volume")!.Value.Should().BeNull();
            _store.Get("audio.muted")!.Value.Should().BeNull();
            _store.Get("audio.device")!.Value.Should().BeNull();
            _store.Get("audio.devices")!.Value!.AsArray().Should().HaveCount(3);
        }
    }

    public class CatalogServiceTests
    {
        [Fact]
        public void Keys_TakeTheirStateFromPlatformCapabilities()
        {
            var capabilities = new FakePlatformCapabilities();
            capabilities.Set(PlatformFeature.CpuTemperature, CapabilityStatus.NeedsSetup("Requires administrator rights"));
            var store = new DataStore(TimeProvider.System);
            store.Register(
            [
                new("cpu.usage", DataValueType.Number, "CPU", Feature: PlatformFeature.CpuUsage),
                new("cpu.temp", DataValueType.Number, "CPU temp", Feature: PlatformFeature.CpuTemperature),
                new("clock.time", DataValueType.String, "No platform feature"),
            ]);

            var keys = new CatalogService(store, capabilities, new ActionDispatcher([], capabilities)).GetKeys()
                .ToDictionary(k => k.Info.Key, k => k.Status);

            keys["cpu.usage"].State.Should().Be(CapabilityState.Available);
            keys["cpu.temp"].Should().Be(CapabilityStatus.NeedsSetup("Requires administrator rights"));
            keys["clock.time"].State.Should().Be(CapabilityState.Available);
        }

        [Fact]
        public void AKeyMarkedUnsupported_IsUnsupported_ThoughItsFeatureWorks()
        {
            var capabilities = new FakePlatformCapabilities();
            var store = new DataStore(TimeProvider.System);
            store.Register([new("gpu.1.temp", DataValueType.Number, "Intel temp", Feature: PlatformFeature.GpuTemperature, Unsupported: "No sensor")]);

            new CatalogService(store, capabilities, new ActionDispatcher([], capabilities)).GetKeys()
                .Single().Status.Should().Be(CapabilityStatus.Unsupported("No sensor"));
        }

        [Fact]
        public void Actions_TakeTheirStateFromPlatformCapabilities()
        {
            var capabilities = new FakePlatformCapabilities();
            capabilities.Set(PlatformFeature.AudioOutputSwitch, CapabilityStatus.Unsupported("No audio on this machine"));
            var audio = new FakeAudioController();
            var dispatcher = new ActionDispatcher([new SetVolumeAction(audio), new SetDefaultDeviceAction(audio)], capabilities);

            var actions = new CatalogService(new DataStore(TimeProvider.System), capabilities, dispatcher).GetActions()
                .ToDictionary(a => a.Info.Id, a => a.Status);

            actions.Keys.Should().Equal("audio.setDefaultDevice", "audio.setVolume");
            actions["audio.setVolume"].State.Should().Be(CapabilityState.Available);
            actions["audio.setDefaultDevice"].Should().Be(CapabilityStatus.Unsupported("No audio on this machine"));
        }
    }
}
