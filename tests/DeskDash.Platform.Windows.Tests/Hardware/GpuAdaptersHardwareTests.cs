using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    [Trait("Category", "Hardware")]
    public class GpuAdaptersHardwareTests
    {
        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public void Enumerate_FindsTheAdaptersOfThisMachine()
        {
            var all = GpuAdapters.Enumerate();
            foreach (var a in all)
            {
                TestContext.Current.TestOutputHelper?.WriteLine(
                    $"{a.Name} vendor 0x{a.VendorId:X4} device 0x{a.DeviceId:X4} luid 0x{a.Luid:X} dedicated {a.DedicatedMemory / (1024 * 1024)} MB flags {a.Flags} kernel type 0x{a.KernelType:X} gpu {a.IsGpu}");
            }

            all.Should().NotBeEmpty("every Windows machine has at least the Microsoft Basic Render Driver");
            all.Should().OnlyContain(a => !string.IsNullOrWhiteSpace(a.Name) && a.Luid != 0);

            var gpus = GpuAdapters.Order(all);
            gpus.Should().NotContain(a => (a.Flags & 2) != 0, "the software adapter is not a GPU");
            TestContext.Current.TestOutputHelper?.WriteLine("Ordered: " + string.Join(", ", gpus.Select(g => g.Name)));
        }
    }
}
