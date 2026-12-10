using System.Text;
using DeskDash.Server.Usb;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Usb
{
    public class AdbProtocolTests
    {
        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        [Fact]
        public void ARequest_IsItsLengthInHex_ThenTheText()
        {
            Encoding.ASCII.GetString(AdbProtocol.Request(AdbProtocol.TrackDevices)).Should().Be("0012host:track-devices");
        }

        [Fact]
        public void TheDeviceList_HasOneLinePerDevice()
        {
            AdbProtocol.ParseDevices("R58M12ABCDE\tdevice\n192.168.0.40:41235\tunauthorized\n\n").Should().Equal(
                new AdbDevice("R58M12ABCDE", "device"),
                new AdbDevice("192.168.0.40:41235", "unauthorized"));
            AdbProtocol.ParseDevices("").Should().BeEmpty();
        }

        [Fact]
        public async Task TrackDevices_GivesEveryListUntilTheServerCloses()
        {
            const string first = "R1\tdevice\n";
            var stream = Stream($"OKAY0000{first.Length:x4}{first}");

            var lists = new List<IReadOnlyList<AdbDevice>>();
            await foreach (var list in AdbProtocol.ReadDeviceListsAsync(stream, Ct))
            {
                lists.Add(list);
            }

            lists.Should().HaveCount(2);
            lists[0].Should().BeEmpty("no device at first");
            lists[1].Should().Equal(new AdbDevice("R1", "device"));
        }

        [Fact]
        public async Task ARefusal_SaysWhy()
        {
            var stream = Stream("FAIL000dunknown host!");

            var read = async () =>
            {
                await foreach (var _ in AdbProtocol.ReadDeviceListsAsync(stream, Ct))
                {
                }
            };

            (await read.Should().ThrowAsync<AdbException>()).Which.Message.Should().Contain("unknown host!");
        }

        [Fact]
        public async Task ACutOffAnswer_IsAnError()
        {
            var read = async () =>
            {
                await foreach (var _ in AdbProtocol.ReadDeviceListsAsync(Stream("OKAY0010R1\tdev"), Ct))
                {
                }
            };

            await read.Should().ThrowAsync<AdbException>();
        }

        private static MemoryStream Stream(string text) => new(Encoding.ASCII.GetBytes(text));
    }
}
