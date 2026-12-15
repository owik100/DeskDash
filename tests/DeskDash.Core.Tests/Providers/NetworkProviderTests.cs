using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class NetworkProviderTests
    {
        private const string EthernetId = "11111111-1111-1111-1111-111111111111";
        private const string WifiId = "22222222-2222-2222-2222-222222222222";
        private const string VpnId = "33333333-3333-3333-3333-333333333333";
        private const string BluetoothId = "44444444-4444-4444-4444-444444444444";

        private readonly ListSource _source = new();
        private readonly ManualTimeProvider _time = new();

        private (NetworkProvider Provider, DataStore Store) Create(string adapter = "")
        {
            var provider = new NetworkProvider(_source, _time, adapter);
            var store = new DataStore(_time);
            store.Register(provider.Keys);
            return (provider, store);
        }

        private static NetworkAdapterReading Adapter(string id, string name, ulong rx, ulong tx, bool hardware = true, bool connected = true) =>
            new(id, name, name + " adapter", hardware, connected, rx, tx);

        private void Step(TimeSpan by, params NetworkAdapterReading[] adapters)
        {
            _time.Advance(by);
            _source.Adapters = adapters;
        }

        private static double? Number(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<double>();

        private static string? Text(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<string>();

        [Fact]
        public void Keys_AreTheSpeedsInBitsPerSecond_AndTheAdapter()
        {
            var keys = Create().Provider.Keys;

            keys.Select(k => k.Key).Should().Equal("net.down", "net.up", "net.adapter");
            keys[0].Unit.Should().Be("bit/s");
            keys[0].Precision.Should().Be(0);
            keys[1].Unit.Should().Be("bit/s");
            keys[2].Type.Should().Be(DataValueType.String);
            keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Network);
        }

        [Fact]
        public void FirstSample_HasNoSpeed_SecondSample_IsBitsPerSecond()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 1000, 500)];

            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Number(store, "net.up").Should().BeNull();
            Text(store, "net.adapter").Should().Be("Ethernet");

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 1000 + 125_000, 500 + 12_500));
            provider.Collect(store);

            Number(store, "net.down").Should().Be(1_000_000);
            Number(store, "net.up").Should().Be(100_000);
            Text(store, "net.adapter").Should().Be("Ethernet");
        }

        [Fact]
        public void Speed_UsesTheRealInterval()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0)];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(2), Adapter(EthernetId, "Ethernet", 250_000, 0));
            provider.Collect(store);

            Number(store, "net.down").Should().Be(1_000_000);
            Number(store, "net.up").Should().Be(0);
        }

        [Fact]
        public void Automatic_SumsConnectedHardware_SkipsVirtualAndDisconnected()
        {
            var (provider, store) = Create();
            _source.Adapters =
            [
                Adapter(EthernetId, "Ethernet", 0, 0),
                Adapter(WifiId, "Wi-Fi", 0, 0),
                Adapter(VpnId, "VPN", 0, 0, hardware: false),
                Adapter(BluetoothId, "Bluetooth", 0, 0, connected: false),
            ];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(1),
                Adapter(EthernetId, "Ethernet", 1000, 100),
                Adapter(WifiId, "Wi-Fi", 2000, 200),
                Adapter(VpnId, "VPN", 50_000, 5000, hardware: false),
                Adapter(BluetoothId, "Bluetooth", 70_000, 7000, connected: false));
            provider.Collect(store);

            Number(store, "net.down").Should().Be(3000 * 8);
            Number(store, "net.up").Should().Be(300 * 8);
            Text(store, "net.adapter").Should().Be("Ethernet + Wi-Fi");
        }

        [Fact]
        public void Automatic_NoConnectedHardware_PublishesNulls()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(VpnId, "VPN", 0, 0, hardware: false), Adapter(WifiId, "Wi-Fi", 0, 0, connected: false)];
            provider.Collect(store);
            Step(TimeSpan.FromSeconds(1), Adapter(VpnId, "VPN", 100, 100, hardware: false), Adapter(WifiId, "Wi-Fi", 0, 0, connected: false));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Number(store, "net.up").Should().BeNull();
            Text(store, "net.adapter").Should().BeNull();
        }

        [Fact]
        public void Chosen_Adapter_CountsOnlyIt()
        {
            var (provider, store) = Create(VpnId);
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0), Adapter(VpnId, "VPN", 0, 0, hardware: false)];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 9000, 9000), Adapter(VpnId, "VPN", 1000, 10, hardware: false));
            provider.Collect(store);

            Number(store, "net.down").Should().Be(8000);
            Number(store, "net.up").Should().Be(80);
            Text(store, "net.adapter").Should().Be("VPN");
        }

        [Fact]
        public void Chosen_Adapter_NotConnected_HasNoSpeed_AndSaysSo()
        {
            var (provider, store) = Create(WifiId);
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0), Adapter(WifiId, "Wi-Fi", 0, 0, connected: false)];
            provider.Collect(store);
            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 100, 100), Adapter(WifiId, "Wi-Fi", 100, 100, connected: false));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Number(store, "net.up").Should().BeNull();
            Text(store, "net.adapter").Should().Be("Wi-Fi (not connected)");
        }

        [Fact]
        public void Chosen_Adapter_Missing_PublishesNulls()
        {
            var (provider, store) = Create(BluetoothId);
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0)];
            provider.Collect(store);
            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 100, 100));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Number(store, "net.up").Should().BeNull();
            Text(store, "net.adapter").Should().BeNull();
        }

        [Fact]
        public void CounterGoingDown_GivesNoSpeed_ThenRecovers()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 10_000, 10_000)];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 100, 20_000));
            provider.Collect(store);
            Number(store, "net.down").Should().BeNull();
            Number(store, "net.up").Should().BeNull();

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 1100, 21_000));
            provider.Collect(store);
            Number(store, "net.down").Should().Be(8000);
            Number(store, "net.up").Should().Be(8000);
        }

        [Fact]
        public void GapOver5Seconds_GivesNoSpeed()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0)];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(6), Adapter(EthernetId, "Ethernet", 6_000_000, 0));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
        }

        [Fact]
        public void SetOfAdaptersChanged_GivesNoSpeed()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0), Adapter(WifiId, "Wi-Fi", 5_000_000, 0, connected: false)];
            provider.Collect(store);

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 1000, 0), Adapter(WifiId, "Wi-Fi", 5_000_000, 0));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Text(store, "net.adapter").Should().Be("Ethernet + Wi-Fi");
        }

        [Fact]
        public void SetAdapter_StartsOver()
        {
            var (provider, store) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 0, 0), Adapter(WifiId, "Wi-Fi", 0, 0)];
            provider.Collect(store);

            provider.SetAdapter(WifiId);
            provider.Adapter.Should().Be(WifiId);
            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 1000, 0), Adapter(WifiId, "Wi-Fi", 1000, 0));
            provider.Collect(store);

            Number(store, "net.down").Should().BeNull();
            Text(store, "net.adapter").Should().Be("Wi-Fi");

            Step(TimeSpan.FromSeconds(1), Adapter(EthernetId, "Ethernet", 9000, 0), Adapter(WifiId, "Wi-Fi", 2000, 0));
            provider.Collect(store);
            Number(store, "net.down").Should().Be(8000);
        }

        [Fact]
        public void Adapters_AreTheSourcesList()
        {
            var (provider, _) = Create();
            _source.Adapters = [Adapter(EthernetId, "Ethernet", 1, 2)];

            provider.Adapters().Should().Equal(_source.Adapters);
        }

        private sealed class ListSource : INetworkSource
        {
            public IReadOnlyList<NetworkAdapterReading> Adapters { get; set; } = [];

            public IReadOnlyList<NetworkAdapterReading> Read() => Adapters;
        }
    }
}
