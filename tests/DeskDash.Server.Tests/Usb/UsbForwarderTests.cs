using DeskDash.Server.Usb;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Usb
{
    public sealed class UsbForwarderTests : IDisposable
    {
        private const int Port = 5267;
        private readonly FakeAdb _adb = new() { Found = @"C:\sdk\platform-tools\adb.exe" };
        private readonly UsbForwarder _usb;

        public UsbForwarderTests()
        {
            _usb = new UsbForwarder(_adb, () => Port, NullLogger<UsbForwarder>.Instance);
        }

        public void Dispose() => _usb.Dispose();

        private static AdbDevice Ready(string serial) => new(serial, "device");

        [Fact]
        public void Off_DoesNothing()
        {
            _usb.Status.State.Should().Be(UsbState.Off);
            _adb.Calls.Should().BeEmpty();
        }

        [Fact]
        public async Task WithoutAdb_SaysSo_AndStartsNothing()
        {
            _adb.Found = null;

            _usb.Configure(enabled: true, adbPath: null);

            await WaitUntil(() => _usb.Status.State == UsbState.NoAdb);
            _usb.Status.Message.Should().Contain("not found");
            _adb.Calls.Should().BeEmpty();
        }

        [Fact]
        public async Task AReadyPhone_IsForwardedOnce_AndAnUnauthorizedOneWhenAllowed()
        {
            _usb.Configure(true, null);

            _adb.Send(Ready("R1"), new AdbDevice("R2", "unauthorized"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d is { Serial: "R1", Forwarded: true }));
            _usb.Status.State.Should().Be(UsbState.Watching);
            _usb.Status.Adb.Should().Be(@"C:\sdk\platform-tools\adb.exe");
            _usb.Status.Devices.Single(d => d.Serial == "R2").Should().Match<UsbDeviceStatus>(d => !d.Forwarded && d.State == "unauthorized");

            _adb.Send(Ready("R1"), Ready("R2"));
            await WaitUntil(() => _usb.Status.Devices.All(d => d.Forwarded));

            _adb.Calls.Should().Equal("reverse R1 5267", "reverse R2 5267");
        }

        [Fact]
        public async Task APhonePluggedInAgain_IsForwardedAgain()
        {
            _usb.Configure(true, null);

            _adb.Send(Ready("R1"));
            await WaitUntil(() => _adb.Calls.Count == 1);
            _adb.Send();
            await WaitUntil(() => _usb.Status.Devices.Count == 0);
            _adb.Send(Ready("R1"));
            await WaitUntil(() => _adb.Calls.Count == 2);

            _adb.Calls.Should().Equal("reverse R1 5267", "reverse R1 5267");
        }

        [Fact]
        public async Task WithoutAnAdbServer_StartsIt()
        {
            _adb.Running = false;

            _usb.Configure(true, null);
            _adb.Send(Ready("R1"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d.Forwarded));

            _usb.Status.State.Should().Be(UsbState.Watching);

            _adb.Calls.Should().Equal("start-server", "reverse R1 5267");
        }

        [Fact]
        public async Task AFailedForward_IsShown_AndNotRepeatedForEveryList()
        {
            _adb.FailReverseFor = "R1";
            _usb.Configure(true, null);

            _adb.Send(Ready("R1"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d.Error is not null));
            _adb.Send(Ready("R1"), Ready("R2"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d is { Serial: "R2", Forwarded: true }));

            _usb.Status.Devices.Single(d => d.Serial == "R1").Error.Should().Contain("unauthorized");
            _adb.Calls.Should().Equal("reverse R1 5267", "reverse R2 5267");
        }

        [Fact]
        public async Task TurningOff_RemovesTheForwards_AndStopsWatching()
        {
            _usb.Configure(true, null);
            _adb.Send(Ready("R1"), new AdbDevice("R2", "offline"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d.Forwarded));

            _usb.Configure(false, null);
            await _usb.Idle();

            _adb.Calls.Should().Equal("reverse R1 5267", "remove R1 5267");
            _usb.Status.Should().Match<UsbStatus>(s => s.State == UsbState.Off && s.Devices.Count == 0 && s.Message == null);
        }

        [Fact]
        public async Task StoppingTheServer_RemovesTheForwards()
        {
            _usb.Configure(true, null);
            _adb.Send(Ready("R1"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d.Forwarded));

            await _usb.StopAsync(TestContext.Current.CancellationToken);

            _adb.Calls.Should().Equal("reverse R1 5267", "remove R1 5267");
            _usb.Status.State.Should().Be(UsbState.Off);
        }

        [Fact]
        public async Task StoppingTheServer_WhileOff_DoesNothing()
        {
            await _usb.StopAsync(TestContext.Current.CancellationToken);

            _adb.Calls.Should().BeEmpty();
        }

        [Fact]
        public async Task WhenTheAdbServerStops_ItSaysSo()
        {
            _usb.Configure(true, null);
            _adb.Send(Ready("R1"));
            await WaitUntil(() => _usb.Status.Devices.Any(d => d.Forwarded));

            _adb.StopServer();

            await WaitUntil(() => _usb.Status.State == UsbState.Error);
            _usb.Status.Message.Should().Contain("stopped");
            _usb.Status.Devices.Should().BeEmpty();
        }

        private static async Task WaitUntil(Func<bool> condition)
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (!condition() && DateTime.UtcNow < deadline)
            {
                await Task.Delay(20, TestContext.Current.CancellationToken);
            }

            condition().Should().BeTrue("the condition should hold within 5 s");
        }
    }
}
