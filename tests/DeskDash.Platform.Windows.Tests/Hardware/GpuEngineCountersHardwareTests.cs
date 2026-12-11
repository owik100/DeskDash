using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    [Trait("Category", "Hardware")]
    public class GpuEngineCountersHardwareTests
    {
        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public async Task Read_GivesUsageForTheGpusOfThisMachine()
        {
            using var counters = GpuEngineCounters.TryOpen();
            counters.Should().NotBeNull("Windows 10 1709+ has the GPU Engine counters");

            await Task.Delay(1000, TestContext.Current.CancellationToken);
            var usage = counters!.Read();

            usage.Should().NotBeNull();
            var luids = GpuAdapters.Enumerate().Select(a => a.Luid).ToHashSet();
            foreach (var (luid, value) in usage!)
            {
                TestContext.Current.TestOutputHelper?.WriteLine($"luid 0x{luid:X}: {value:F1} %");
                luids.Should().Contain(luid, "every counter belongs to an adapter Windows lists");
                value.Should().BeInRange(0, 100);
            }
        }
    }
}
