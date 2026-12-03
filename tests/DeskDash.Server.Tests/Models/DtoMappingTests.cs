using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using DeskDash.Server.Models;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Models
{
    public class DtoMappingTests
    {
        private static readonly DateTime Now = new(2026, 12, 3, 12, 0, 0, DateTimeKind.Utc);

        private static DataStore StoreWith(SystemMetrics metrics)
        {
            var source = new FakeSystemMetricsSource(TimeProvider.System) { Fixed = metrics };
            var provider = new SystemMetricsProvider(source);
            var store = new DataStore(TimeProvider.System);
            store.Register(provider.Keys);
            provider.Collect(store);
            return store;
        }

        [Fact]
        public void SystemStatus_MapsAllValues()
        {
            var store = StoreWith(new SystemMetrics(45.5, 55, 60, 6_000, 10_000, [new GpuMetrics(0, "GPU", 30, 50)]));

            SystemStatusDto.From(store, Now).Should().BeEquivalentTo(new SystemStatusDto
            {
                CpuUsage = 45.5f,
                CpuTemperature = 55,
                RamUsage = 60,
                GpuUsage = 30,
                GpuTemperature = 50,
                Timestamp = Now,
            });
        }

        [Fact]
        public void SystemStatus_UnavailableValuesBecomeZero()
        {
            var dto = SystemStatusDto.From(StoreWith(new SystemMetrics(null, null, null, null, null, [])), Now);

            dto.CpuUsage.Should().Be(0);
            dto.CpuTemperature.Should().Be(0);
            dto.RamUsage.Should().Be(0);
            dto.GpuUsage.Should().Be(0);
            dto.GpuTemperature.Should().Be(0);
        }

        [Fact]
        public void SystemStatus_TakesGpuValuesFromFirstAdapterThatReportsThem()
        {
            var store = StoreWith(new SystemMetrics(null, null, null, null, null,
            [
                new GpuMetrics(0, "Integrated", Usage: null, Temperature: null),
                new GpuMetrics(1, "Discrete", Usage: 70, Temperature: 65),
            ]));

            var dto = SystemStatusDto.From(store, Now);

            dto.GpuUsage.Should().Be(70);
            dto.GpuTemperature.Should().Be(65);
        }

        [Fact]
        public void AudioDevicesList_MapsDevicesAndDefaultId()
        {
            var dto = AudioDevicesListDto.From(
                [new AudioDevice("a", "Speakers", false), new AudioDevice("b", "Headphones", true)], Now);

            dto.Devices.Select(d => d.Id).Should().Equal("a", "b");
            dto.Devices.Should().OnlyContain(d => d.State == "Active");
            dto.DefaultDeviceId.Should().Be("b");
            dto.Timestamp.Should().Be(Now);
        }

        [Fact]
        public void AudioDevicesList_WithoutDefault_HasNullDefaultId()
        {
            AudioDevicesListDto.From([new AudioDevice("a", "Speakers", false)], Now)
                .DefaultDeviceId.Should().BeNull();
        }

        [Fact]
        public void VolumeInfo_MapsValues()
        {
            var dto = VolumeInfoDto.From(new AudioVolume(35, true, "a", "Speakers"), Now);

            dto.Should().BeEquivalentTo(new VolumeInfoDto { Volume = 35, IsMuted = true, DeviceName = "Speakers", Timestamp = Now });
        }
    }
}
