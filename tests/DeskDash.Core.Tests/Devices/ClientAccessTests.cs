using DeskDash.Core.Actions;
using DeskDash.Core.Devices;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Devices
{
    public sealed class ClientAccessTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly DeviceRegistry _devices;
        private readonly ClientAccess _access;

        public ClientAccessTests()
        {
            _devices = new DeviceRegistry(Path.Combine(_folder, "devices.json"), new ManualTimeProvider(), NullLogger<DeviceRegistry>.Instance);
            _access = new ClientAccess(_devices);
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Fact]
        public void ADevicesToken_IsThatDevice_AndRunsActions()
        {
            var paired = _devices.Add("Pixel 7");

            var identity = _access.Identify(paired.Token);

            identity.Should().Be(new ClientIdentity(ClientRole.Device, paired.Device));
            identity!.CanRunActions.Should().BeTrue();
        }

        [Fact]
        public void AStrongAction_IsForTheApp_AndForABrowserOnceAllowed_UntilThePanelSaysOtherwise()
        {
            var phone = _devices.Add("Pixel 7").Device;
            var browser = _devices.Add("Safari", DeviceKind.Browser).Device;
            var asPhone = new ClientIdentity(ClientRole.Device, phone);
            var asBrowser = new ClientIdentity(ClientRole.Device, browser);

            _access.AccessTo(ActionClass.Light, asPhone).Should().Be(ActionAccess.Allowed);
            _access.AccessTo(ActionClass.Light, asBrowser).Should().Be(ActionAccess.Allowed);
            _access.AccessTo(ActionClass.Light, ClientIdentity.Viewer).Should().Be(ActionAccess.ReadOnly);
            _access.AccessTo(ActionClass.Strong, asPhone).Should().Be(ActionAccess.Allowed);
            _access.AccessTo(ActionClass.Strong, asBrowser).Should().Be(ActionAccess.TurnedOff);
            _access.AccessToMouse(asPhone).Should().Be(ActionAccess.TurnedOff, "the app needs it turned on too");
            _access.AccessToMouse(ClientIdentity.Viewer).Should().Be(ActionAccess.ReadOnly);

            _devices.Update(phone.Id, "Pixel 7", null, strongActions: false);
            _devices.Update(browser.Id, "Safari", null, strongActions: true);
            _devices.Update(phone.Id, "Renamed", null).Should().Match<PairedDevice>(d => !d.StrongActions, "a new name leaves it");

            _access.AccessTo(ActionClass.Strong, asPhone).Should().Be(ActionAccess.TurnedOff, "it is looked up, not taken from the connection");
            _access.AccessTo(ActionClass.Strong, asBrowser).Should().Be(ActionAccess.Allowed);
            _access.AccessTo(ActionClass.Strong, ClientIdentity.Viewer).Should().Be(ActionAccess.ReadOnly);

            _devices.Remove(browser.Id);
            _access.AccessTo(ActionClass.Strong, asBrowser).Should().Be(ActionAccess.TurnedOff);
        }

        [Fact]
        public void TheViewerToken_ReadsOnly()
        {
            var identity = _access.Identify(_access.ViewerToken);

            identity.Should().Be(ClientIdentity.Viewer);
            identity!.CanRunActions.Should().BeFalse();
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("made-up")]
        public void AnyOtherToken_IsNobody(string? token)
        {
            _devices.Add("Pixel 7");

            _access.Identify(token).Should().BeNull();
        }

        [Fact]
        public void AnUnpairedDevicesToken_IsNobody()
        {
            var paired = _devices.Add("Pixel 7");

            _devices.Remove(paired.Device.Id);

            _access.Identify(paired.Token).Should().BeNull();
        }

        [Fact]
        public void EachAccess_HasItsOwnViewerToken()
        {
            new ClientAccess(_devices).ViewerToken.Should().NotBe(_access.ViewerToken);
        }
    }
}
