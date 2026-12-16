using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    /// <summary>Opening LibreHardwareMonitor takes a while, so all tests share one source.</summary>
    public sealed class MetricsSourceFixture : IDisposable
    {
        public WindowsSystemMetricsSource Source { get; } = new(NullLogger<WindowsSystemMetricsSource>.Instance);

        public void Dispose() => Source.Dispose();
    }

    [Trait("Category", "Hardware")]
    public class WindowsSystemMetricsSourceHardwareTests : IClassFixture<MetricsSourceFixture>
    {
        private readonly WindowsSystemMetricsSource _source;

        public WindowsSystemMetricsSourceHardwareTests(MetricsSourceFixture fixture)
        {
            _source = fixture.Source;
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Read_ReturnsCpuAndMemory()
        {
            var metrics = _source.Read();

            metrics.CpuUsage.Should().NotBeNull().And.BeInRange(0, 100);
            metrics.RamUsage.Should().NotBeNull().And.BeInRange(1, 100);
            metrics.RamTotalBytes.Should().BeGreaterThan(0);
            metrics.RamUsedBytes.Should().BeInRange(1, metrics.RamTotalBytes!.Value);
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Read_GpusHaveSequentialIndexesAndPlausibleValues()
        {
            var gpus = _source.Read().Gpus;

            gpus.Select(g => g.Index).Should().Equal(Enumerable.Range(0, gpus.Count));
            foreach (var gpu in gpus)
            {
                gpu.Name.Should().NotBeNullOrWhiteSpace();
                if (gpu.Usage is { } usage) usage.Should().BeInRange(0, 100);
                if (gpu.Temperature is { } temperature) temperature.Should().BeInRange(1, 120);
                if (gpu.PowerWatts is { } watts) watts.Should().BeInRange(0, 1000);
                if (gpu.FanRpm is { } rpm) rpm.Should().BeInRange(0, 10_000, "0 while the fan stops on a cool card");
                if (gpu.FanPercent is { } percent) percent.Should().BeInRange(0, 100);
                if (!gpu.HasPower) gpu.PowerWatts.Should().BeNull();
            }
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Read_CpuTemperature_IsPlausibleWhenPresent()
        {
            // Without administrator rights the CPU's power sensors read 0 W: that must come out as no value, never 0.
            if (_source.Read().CpuPower is { } watts) watts.Should().BeInRange(0.1, 1000);
            // Without administrator rights LibreHardwareMonitor usually has no CPU temperature: null is fine.
            if (_source.Read().CpuTemperature is { } temperature)
            {
                temperature.Should().BeInRange(1, 120);
            }
        }

        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public async Task Read_IsSafeFromSeveralThreads()
        {
            var reads = Enumerable.Range(0, 8).Select(_ => Task.Run(_source.Read));

            var results = await Task.WhenAll(reads);

            results.Should().AllSatisfy(m => m.CpuUsage.Should().NotBeNull());
        }
    }
}
