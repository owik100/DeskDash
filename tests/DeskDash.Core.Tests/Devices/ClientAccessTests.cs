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
