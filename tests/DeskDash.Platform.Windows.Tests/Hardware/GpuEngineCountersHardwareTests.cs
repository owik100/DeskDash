using System.Runtime.InteropServices;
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

        /// <summary>
        /// A game started after the server must show up: the query opened at startup has to pick up processes
        /// that start using the GPU later. This test process starts using it itself by creating a Direct3D device.
        /// </summary>
        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public async Task ProcessThatStartsUsingTheGpuLater_AppearsInAnOpenQuery()
        {
            using var counters = GpuEngineCounters.TryOpen();
            var self = $"pid_{Environment.ProcessId}_";
            if (counters!.ReadInstances()!.Any(s => s.Key.StartsWith(self)))
            {
                // Other hardware tests in this process (LibreHardwareMonitor) already use the GPU.
                Assert.Skip("This test process already uses the GPU; run this test alone (--filter-method *ProcessThatStartsUsingTheGpuLater*)");
            }

            var device = CreateDirect3DDevice();
            try
            {
                // Read once a second, as the server does: the process shows up from the second read.
                var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(5);
                var seen = false;
                while (!seen && DateTime.UtcNow < deadline)
                {
                    await Task.Delay(1000, TestContext.Current.CancellationToken);
                    seen = counters.ReadInstances()!.Any(s => s.Key.StartsWith(self));
                }

                seen.Should().BeTrue("the wildcard counter picks up processes that start using the GPU later");
            }
            finally
            {
                Marshal.Release(device);
            }
        }

        private static nint CreateDirect3DDevice()
        {
            const int hardware = 1;   // D3D_DRIVER_TYPE_HARDWARE
            const uint sdkVersion = 7; // D3D11_SDK_VERSION
            var hr = D3D11CreateDevice(0, hardware, 0, 0, 0, 0, sdkVersion, out var device, out _, out var context);
            Marshal.ThrowExceptionForHR(hr);
            Marshal.Release(context);
            return device;
        }

        [DllImport("d3d11.dll", ExactSpelling = true)]
        private static extern int D3D11CreateDevice(
            nint adapter, int driverType, nint software, uint flags, nint featureLevels, uint featureLevelCount,
            uint sdkVersion, out nint device, out int featureLevel, out nint immediateContext);
    }
}
