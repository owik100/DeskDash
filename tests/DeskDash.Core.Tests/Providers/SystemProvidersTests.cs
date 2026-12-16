using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class SystemProvidersTests
    {
        private static DataStore StoreFor(IDataProvider provider)
        {
            var store = new DataStore(TimeProvider.System);
            store.Register(provider.Keys);
            return store;
        }

        private static object? Value(IDataStore store, string key) => store.Get(key)!.Value switch
        {
            null => null,
            var node when node.GetValueKind() == System.Text.Json.JsonValueKind.Number => node.GetValue<double>(),
            var node => node.GetValue<bool>(),
        };

        [Fact]
        public void Uptime_IsInSeconds_InWholeMinutes_WithoutAPlatformFeature()
        {
            var sinceBoot = TimeSpan.FromDays(3) + TimeSpan.FromHours(4) + TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(59.9);
            var provider = new UptimeProvider(() => sinceBoot);
            var store = StoreFor(provider);

            provider.Collect(store);

            var key = provider.Keys.Should().ContainSingle().Subject;
            key.Should().Match<DataKeyInfo>(k => k.Key == "system.uptime" && k.Unit == "s" && k.Type == DataValueType.Number && k.Feature == null);
            Value(store, "system.uptime").Should().Be(((3 * 24 + 4) * 60 + 5) * 60.0, "it changes once a minute, not every second");
            provider.Interval.Should().BeLessThanOrEqualTo(TimeSpan.FromSeconds(15));
        }

        [Fact]
        public void Battery_Keys()
        {
            var keys = new BatteryProvider(new Battery()).Keys;

            keys.Select(k => k.Key).Should().Equal("battery.level", "battery.plugged", "battery.remaining");
            keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Battery);
            keys[0].Unit.Should().Be("%");
            keys[1].Type.Should().Be(DataValueType.Bool);
            keys[2].Unit.Should().Be("s");
        }

        [Fact]
        public void Battery_OnBattery_LevelAndTimeLeftInWholeMinutes()
        {
            var battery = new Battery { Reading = new BatteryReading(64, false, TimeSpan.FromMinutes(131.7)) };
            var provider = new BatteryProvider(battery);
            var store = StoreFor(provider);

            provider.Collect(store);

            Value(store, "battery.level").Should().Be(64.0);
            Value(store, "battery.plugged").Should().Be(false);
            Value(store, "battery.remaining").Should().Be(131 * 60.0);
        }

        [Fact]
        public void Battery_PluggedIn_HasNoTimeLeft_AndNoBattery_IsEmpty()
        {
            var battery = new Battery { Reading = new BatteryReading(100, true, TimeSpan.FromHours(5)) };
            var provider = new BatteryProvider(battery);
            var store = StoreFor(provider);

            provider.Collect(store);
            Value(store, "battery.plugged").Should().Be(true);
            Value(store, "battery.remaining").Should().BeNull("on mains it doesn't run out; an estimate then would mislead");

            battery.Reading = new BatteryReading(50, null, TimeSpan.FromMinutes(90));
            provider.Collect(store);
            Value(store, "battery.remaining").Should().Be(90 * 60.0, "with the mains unknown the estimate still shows");

            battery.Reading = null;
            provider.Collect(store);
            Value(store, "battery.level").Should().BeNull();
            Value(store, "battery.plugged").Should().BeNull();
        }

        private sealed class Battery : IBatterySource
        {
            public BatteryReading? Reading { get; set; }

            public BatteryReading? Read() => Reading;
        }
    }
}
