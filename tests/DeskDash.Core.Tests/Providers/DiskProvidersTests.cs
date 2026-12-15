using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class DiskProvidersTests
    {
        private const long Gb = 1024L * 1024 * 1024;

        private readonly ListSource _source = new()
        {
            Space = [new DiskSpaceReading("C", "Windows", 1000 * Gb, 250 * Gb), new DiskSpaceReading("D", "", 2000 * Gb, 1000 * Gb)],
        };

        private static DataStore StoreFor(IDataProvider provider)
        {
            var store = new DataStore(TimeProvider.System);
            store.Register(provider.Keys);
            return store;
        }

        private static double? Number(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<double>();

        private static string? Text(IDataStore store, string key) => store.Get(key)!.Value?.GetValue<string>();

        [Fact]
        public void Space_Keys_PerDrive_WithUnitsAndTheTotalAsTheTop()
        {
            var keys = new DiskSpaceProvider(_source).Keys;

            keys.Select(k => k.Key).Should().Equal(
                "disk.c.usage", "disk.c.used", "disk.c.free", "disk.c.total", "disk.c.name",
                "disk.d.usage", "disk.d.used", "disk.d.free", "disk.d.total", "disk.d.name");
            keys.Single(k => k.Key == "disk.c.usage").Unit.Should().Be("%");
            keys.Single(k => k.Key == "disk.c.used").Should().Match<DataKeyInfo>(k => k.Unit == "B" && k.MaxKey == "disk.c.total");
            keys.Single(k => k.Key == "disk.c.total").Constant.Should().BeTrue();
            keys.Single(k => k.Key == "disk.c.name").Type.Should().Be(DataValueType.String);
            keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Disks);
            keys.Single(k => k.Key == "disk.c.usage").Description.Should().Contain("C: (Windows)");
            keys.Single(k => k.Key == "disk.d.usage").Description.Should().Contain("D:").And.NotContain("()");
        }

        [Fact]
        public void Space_Values_UsageUsedFreeTotalAndName()
        {
            var provider = new DiskSpaceProvider(_source);
            var store = StoreFor(provider);

            provider.Collect(store);

            Number(store, "disk.c.usage").Should().Be(75);
            Number(store, "disk.c.used").Should().Be(750 * Gb);
            Number(store, "disk.c.free").Should().Be(250 * Gb);
            Number(store, "disk.c.total").Should().Be(1000 * Gb);
            Text(store, "disk.c.name").Should().Be("Windows");
            Text(store, "disk.d.name").Should().Be("D:", "a drive without a label is named by its letter, as the card would be empty otherwise");
            Number(store, "disk.d.usage").Should().Be(50);
        }

        [Fact]
        public void Space_DriveGone_ItsKeysGoEmpty_ADriveFoundLaterIsNotPublished()
        {
            var provider = new DiskSpaceProvider(_source);
            var store = StoreFor(provider);
            provider.Collect(store);

            _source.Space = [new DiskSpaceReading("C", "Windows", 1000 * Gb, 200 * Gb), new DiskSpaceReading("E", "USB", 16 * Gb, 8 * Gb)];
            provider.Collect(store);

            Number(store, "disk.c.free").Should().Be(200 * Gb);
            Number(store, "disk.d.usage").Should().BeNull();
            Text(store, "disk.d.name").Should().BeNull();
            store.GetInfo("disk.e.usage").Should().BeNull();
        }

        [Fact]
        public void Activity_Keys_PerDrive_InBytesPerSecond()
        {
            var keys = new DiskActivityProvider(_source).Keys;

            keys.Select(k => k.Key).Should().Equal("disk.c.read", "disk.c.write", "disk.c.active", "disk.d.read", "disk.d.write", "disk.d.active");
            keys.Single(k => k.Key == "disk.c.read").Unit.Should().Be("B/s");
            keys.Single(k => k.Key == "disk.c.write").Unit.Should().Be("B/s");
            keys.Single(k => k.Key == "disk.c.active").Unit.Should().Be("%");
            keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Disks && k.Precision == 0);
            keys.Single(k => k.Key == "disk.c.active").Description.Should().Contain("C: (Windows)");
        }

        [Fact]
        public void Activity_Values_AndEmptyWhenADriveCannotBeRead()
        {
            var provider = new DiskActivityProvider(_source);
            var store = StoreFor(provider);
            _source.ActivityOf["C"] = new DiskActivityReading(1_500_000, 250_000, 42);

            provider.Collect(store);

            Number(store, "disk.c.read").Should().Be(1_500_000);
            Number(store, "disk.c.write").Should().Be(250_000);
            Number(store, "disk.c.active").Should().Be(42);
            Number(store, "disk.d.read").Should().BeNull();
            Number(store, "disk.d.active").Should().BeNull();
        }

        [Fact]
        public void DrivesCannotBeListedAtStart_NoDiskKeys_TheServerStillStarts()
        {
            var failing = new ListSource { Fail = true };

            new DiskSpaceProvider(failing).Keys.Should().BeEmpty();
            new DiskActivityProvider(failing).Keys.Should().BeEmpty();
        }

        private sealed class ListSource : IDiskSource
        {
            public IReadOnlyList<DiskSpaceReading> Space { get; set; } = [];

            public Dictionary<string, DiskActivityReading> ActivityOf { get; } = new();

            public bool Fail { get; init; }

            public IReadOnlyList<DiskSpaceReading> Drives() => Fail ? throw new IOException("drives can't be listed") : Space;

            public DiskActivityReading? Activity(string letter) => ActivityOf.GetValueOrDefault(letter);
        }
    }
}
