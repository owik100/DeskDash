using DeskDash.Platform.Windows.Network;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Network
{
    public class WindowsNetworkSourceTests
    {
        private const byte Hardware = 1;
        private const byte Filter = 2;

        [Fact]
        public void Row_HasTheWindowsSize()
        {
            WindowsNetworkSource.RowSize.Should().Be(1352, "MIB_IF_ROW2 is 1352 bytes on 64-bit Windows; a wrong layout reads garbage");
        }

        [Theory]
        [InlineData(Hardware, 6u, 1u, true, true, true)]     // Ethernet, up
        [InlineData(Hardware, 71u, 1u, true, true, true)]    // Wi-Fi, up
        [InlineData(Hardware, 71u, 2u, true, true, false)]   // Wi-Fi, down
        [InlineData(0, 6u, 1u, true, false, true)]           // Hyper-V vEthernet, a VPN's virtual card
        [InlineData(Hardware, 131u, 1u, true, false, true)]  // a tunnel never counts as hardware
        [InlineData(Hardware | Filter, 71u, 1u, false, false, false)] // a filter driver on the Wi-Fi card: the same traffic again
        [InlineData(0, 24u, 1u, false, false, false)]        // loopback
        public void Classify_KeepsRealAndVirtualCards_LeavesOutFiltersAndLoopback(
            byte flags, uint type, uint operStatus, bool listed, bool hardware, bool connected)
        {
            var kind = WindowsNetworkSource.Classify(flags, type, operStatus);

            kind.Listed.Should().Be(listed);
            if (listed)
            {
                kind.Hardware.Should().Be(hardware);
                kind.Connected.Should().Be(connected);
            }
        }

        [Fact]
        public void Read_ListsAdapters_WithStableIds_AndCountersThatDoNotGoBack()
        {
            var source = new WindowsNetworkSource();

            var first = source.Read();
            var second = source.Read();

            first.Select(a => Guid.Parse(a.Id)).Should().NotContain(Guid.Empty);
            first.Should().OnlyContain(a => !string.IsNullOrWhiteSpace(a.Name));
            first.Select(a => a.Id).Should().OnlyHaveUniqueItems();
            foreach (var later in second)
            {
                if (first.FirstOrDefault(a => a.Id == later.Id) is { } earlier)
                {
                    later.BytesReceived.Should().BeGreaterThanOrEqualTo(earlier.BytesReceived);
                    later.BytesSent.Should().BeGreaterThanOrEqualTo(earlier.BytesSent);
                }
            }

            foreach (var a in first)
            {
                TestContext.Current.TestOutputHelper?.WriteLine(
                    $"{a.Name} | {a.Description} | hardware {a.IsHardware} connected {a.IsConnected} rx {a.BytesReceived} tx {a.BytesSent}");
            }
        }
    }
}
