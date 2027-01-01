using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class GpuAdaptersTests
    {
        private const ulong MB = 1024 * 1024;

        // As reported on a desktop with an RTX 4060, the Intel UHD 770, a Parsec virtual screen and the software adapter.
        private static readonly GpuAdapter Nvidia = new("NVIDIA GeForce RTX 4060", 0x10DE, 0x2882, 0x12F7E, 7957 * MB, 0, 0x31B);
        private static readonly GpuAdapter Intel = new("Intel(R) UHD Graphics 770", 0x8086, 0x4680, 0x14346, 128 * MB, 0, 0x2323);
        private static readonly GpuAdapter Parsec = new("NVIDIA GeForce RTX 4060", 0x10DE, 0x2882, 0x1F8C4, 7957 * MB, 0, 0x342);
        private static readonly GpuAdapter BasicRender = new("Microsoft Basic Render Driver", 0x1414, 0x008C, 0x142D7, 0, 2, 0x105);

        [Fact]
        public void HasOwnMemory_AGraphicsCard_NotAnIntegratedGpu()
        {
            Nvidia.HasOwnMemory.Should().BeTrue();
            Intel.HasOwnMemory.Should().BeFalse("its 128 MB is a slice of the computer's memory");
            (Intel with { DedicatedMemory = 1024 * MB }).HasOwnMemory.Should().BeTrue();
            (Intel with { DedicatedMemory = 990 * MB }).HasOwnMemory.Should().BeTrue("a 1 GB card reports a little less (GT 710, GT 730)");
            (Intel with { DedicatedMemory = 512 * MB }).HasOwnMemory.Should().BeFalse("the most an integrated GPU sets aside");
        }

        [Fact]
        public void NoMemoryReason_SaysWhyACardHasNoMemoryKeys()
        {
            GpuAdapters.NoMemoryReason(Nvidia, countersOpen: true).Should().BeNull();
            GpuAdapters.NoMemoryReason(Intel, countersOpen: true).Should().Contain("integrated GPU");
            GpuAdapters.NoMemoryReason(Nvidia, countersOpen: false).Should().Be("does not report its video memory: the Windows memory counters are off");
            GpuAdapters.NoMemoryReason(null, countersOpen: true).Should().Be("does not report its video memory: Windows did not list it among its graphics adapters");
        }

        [Fact]
        public void NeedIntelDriver_OnlyForAnIntelCard_OrWithNothingToTellFrom()
        {
            GpuAdapters.NeedIntelDriver([Nvidia, Intel]).Should().BeFalse("an integrated GPU's usage comes from Windows");
            GpuAdapters.NeedIntelDriver([Intel]).Should().BeFalse();
            GpuAdapters.NeedIntelDriver([Intel with { DedicatedMemory = 8096 * MB }]).Should().BeTrue("the temperature of an Arc card comes from it");
            GpuAdapters.NeedIntelDriver([]).Should().BeTrue();
        }

        [Fact]
        public void Order_KeepsRealGpus_DropsVirtualScreensAndSoftware()
        {
            GpuAdapters.Order([Intel, Parsec, BasicRender, Nvidia]).Should().Equal(Nvidia, Intel);
        }

        [Fact]
        public void IsGpu_UsesTheDxgiFlags_WhenTheKernelCantBeAsked()
        {
            (Nvidia with { KernelType = null }).IsGpu.Should().BeTrue();
            (BasicRender with { KernelType = null }).IsGpu.Should().BeFalse("DXGI marks it as software");
            new GpuAdapter("Remote Display", 0x1414, 0, 1, 0, Flags: 1).IsGpu.Should().BeFalse("DXGI marks it as remote");
        }

        [Fact]
        public void Order_GraphicsCardFirst_EvenWhenTheIntegratedGpuDrivesTheScreen()
        {
            // DXGI lists the adapter with the main screen first.
            GpuAdapters.Order([Intel, Nvidia]).Should().Equal(Nvidia, Intel);
        }

        [Fact]
        public void Order_TwoIdenticalCards_KeepTheirWindowsOrder_AndAppearOnce()
        {
            var first = Nvidia;
            var second = Nvidia with { Luid = 0x20000 };

            GpuAdapters.Order([first, second, first]).Should().Equal(first, second);
        }

        [Fact]
        public void Order_SameMemory_ByName()
        {
            var amd = new GpuAdapter("AMD Radeon RX 7600", 0x1002, 0x7480, 0x30000, 7957 * MB, 0, 0x31B);

            GpuAdapters.Order([Nvidia, amd]).Should().Equal(amd, Nvidia);
        }

        [Fact]
        public void Match_ByVendorAndName()
        {
            var lhm = new[] { new LhmGpu("Intel(R) UHD Graphics 770", 0x8086), new LhmGpu("NVIDIA GeForce RTX 4060", 0x10DE) };

            GpuAdapters.Match([Nvidia, Intel], lhm).Should().Equal(1, 0);
        }

        [Fact]
        public void Match_SingleCardOfAVendor_EvenWithADifferentName()
        {
            var amd = new GpuAdapter("AMD Radeon RX 6800 XT", 0x1002, 0x73BF, 0x30000, 16000 * MB);
            var lhm = new[] { new LhmGpu("Radeon RX 6800 XT", 0x1002) };

            GpuAdapters.Match([amd], lhm).Should().Equal(0);
        }

        [Fact]
        public void Match_GpuUnknownToLibreHardwareMonitor_IsNull()
        {
            var qualcomm = new GpuAdapter("Qualcomm(R) Adreno(TM) X1-85 GPU", 0x4D4F4351, 0x36334330, 0x40000, 0);
            var lhm = new[] { new LhmGpu("NVIDIA GeForce RTX 4060", 0x10DE) };

            GpuAdapters.Match([qualcomm, Nvidia], lhm).Should().Equal(null, 0);
        }

        [Fact]
        public void Match_TwoIdenticalCards_PairInOrder_AndEachLhmGpuOnce()
        {
            var second = Nvidia with { Luid = 0x20000 };
            var lhm = new[] { new LhmGpu("NVIDIA GeForce RTX 4060", 0x10DE), new LhmGpu("NVIDIA GeForce RTX 4060", 0x10DE) };

            GpuAdapters.Match([Nvidia, second], lhm).Should().Equal(0, 1);
            GpuAdapters.Match([Nvidia, second], lhm.Take(1).ToList()).Should().Equal(0, null);
        }

        [Fact]
        public void Match_TwoCardsOfAVendorWithOtherNames_AreNotGuessed()
        {
            var a = new GpuAdapter("AMD Radeon RX 7900 XTX", 0x1002, 1, 0x1, 24000 * MB);
            var b = new GpuAdapter("AMD Radeon RX 6600", 0x1002, 2, 0x2, 8000 * MB);
            var lhm = new[] { new LhmGpu("Radeon RX 7900 XTX", 0x1002), new LhmGpu("Radeon RX 6600", 0x1002) };

            GpuAdapters.Match([a, b], lhm).Should().Equal(new int?[] { null, null });
        }
    }
}
