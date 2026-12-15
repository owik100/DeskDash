using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    public class GpuEngineCountersTests
    {
        private const long Nvidia = 0x12F7E;
        private const long Intel = 0x14346;

        private static KeyValuePair<string, double> Sample(int pid, long luid, int engine, string type, double value) =>
            new($"pid_{pid}_luid_0x{luid >> 32:X8}_0x{luid & 0xFFFFFFFF:X8}_phys_0_eng_{engine}_engtype_{type}", value);

        [Fact]
        public void EachEngineIsSummedOverProcesses_AndTheBusiestCounts()
        {
            var usage = GpuEngineCounters.BusiestEnginePerAdapter(
            [
                Sample(100, Nvidia, 0, "3D", 40),
                Sample(200, Nvidia, 0, "3D", 25),          // the game and the browser on the same 3D engine: 65
                Sample(200, Nvidia, 6, "VideoEncode", 30),
                Sample(300, Nvidia, 2, "Copy", 1),
                Sample(400, Intel, 0, "3D", 2),
                Sample(400, Intel, 5, "VideoDecode", 9),   // video decoding is the busiest engine of the Intel GPU
            ]);

            usage.Should().HaveCount(2);
            usage[Nvidia].Should().Be(65);
            usage[Intel].Should().Be(9);
        }

        [Fact]
        public void AnEngineIsAtMost100()
        {
            var usage = GpuEngineCounters.BusiestEnginePerAdapter(
                [Sample(1, Nvidia, 0, "3D", 70), Sample(2, Nvidia, 0, "3D", 45)]);

            usage[Nvidia].Should().Be(100);
        }

        [Fact]
        public void EnginesWithoutAType_Count()
        {
            // Some drivers leave the engine type empty ("..._eng_6_engtype_").
            var usage = GpuEngineCounters.BusiestEnginePerAdapter([Sample(1, Intel, 6, "", 12)]);

            usage[Intel].Should().Be(12);
        }

        [Fact]
        public void LuidWithAHighPart_IsReadFully()
        {
            const long luid = 0x00000001_0000ABCD;

            GpuEngineCounters.BusiestEnginePerAdapter([Sample(1, luid, 0, "3D", 5)]).Should().ContainKey(luid);
        }

        [Fact]
        public void UnknownInstancesAndBadValues_AreIgnored()
        {
            var usage = GpuEngineCounters.BusiestEnginePerAdapter(
            [
                new("_Total", 50),
                new("pid_1_something_else", 50),
                Sample(1, Nvidia, 0, "3D", double.NaN),
                Sample(1, Nvidia, 1, "Copy", -3),
                Sample(1, Nvidia, 2, "Copy", 4),
            ]);

            usage.Should().ContainSingle().Which.Should().Be(new KeyValuePair<long, double>(Nvidia, 4));
        }

        [Fact]
        public void DedicatedMemory_PerAdapter_SummedOverItsPhysicalParts()
        {
            var memory = GpuEngineCounters.DedicatedMemoryPerAdapter(
            [
                new("luid_0x00000000_0x00012ba3_phys_0", 100),
                new("luid_0x00000000_0x00012ba3_phys_1", 50),
                new("luid_0x00000001_0x00000002_phys_0", 7),
                new("luid_0x00000000_0x00000003_phys_0", double.NaN),
                new("_Total", 1),
            ]);

            memory.Should().BeEquivalentTo(new Dictionary<long, double> { [0x12ba3] = 150, [(1L << 32) | 2] = 7 });
        }

        [Fact]
        public void NoInstances_NoUsage()
        {
            GpuEngineCounters.BusiestEnginePerAdapter([]).Should().BeEmpty();
        }
    }
}
