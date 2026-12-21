using System.Net;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    public class ListenAddressesTests
    {
        private static readonly IPAddress[] Lan = [IPAddress.Parse("192.168.0.102")];

        [Fact]
        public void EveryCard_ShowsLocalhostAndTheLanAddressForThePhone()
        {
            var text = ListenAddresses.Describe(["http://0.0.0.0:5267"], Lan);

            text.Should().Contain("This computer:          http://localhost:5267")
                .And.Contain("Phone (same network):   http://192.168.0.102:5267");
        }

        [Theory]
        [InlineData("http://[::]:5267")]
        [InlineData("http://+:5267")]
        [InlineData("http://*:5267")]
        public void OtherWaysToSayEveryCard_AreTheSame(string address)
        {
            ListenAddresses.Describe([address], Lan).Should().Contain("http://192.168.0.102:5267");
        }

        [Fact]
        public void TheAdminKey_IsOnlyInItsOwnLine_NeverInTheLogText()
        {
            ListenAddresses.Describe(["http://0.0.0.0:5267"], Lan).Should().Contain("Admin panel:            http://localhost:5267/admin/")
                .And.NotContain("key=");

            ListenAddresses.AdminKeyLink(["http://0.0.0.0:5267"], Lan, "secret").Should()
                .Contain("http://localhost:5267/admin/?key=secret").And.Contain("then http://localhost:5267/admin/ works");
            ListenAddresses.AdminKeyLink(["http://192.168.0.102:5267"], Lan, "secret").Should().BeNull("no address on this computer");
        }

        [Fact]
        public void LocalhostOnly_SaysPhonesCannotConnect()
        {
            var text = ListenAddresses.Describe(["http://localhost:5267", "http://127.0.0.1:5267"], Lan);

            text.Should().Contain("http://localhost:5267").And.Contain("this computer only").And.NotContain("192.168");
            text.Split(Environment.NewLine).Count(l => l.Contains("This computer")).Should().Be(1);
        }

        [Fact]
        public void AFixedLanAddress_IsShownAsItIs()
        {
            ListenAddresses.Describe(["http://192.168.0.102:5267"], Lan).Should().Contain("Phone (same network):   http://192.168.0.102:5267");
        }

        [Fact]
        public void Network_GivesThePhoneAddressesOnly()
        {
            ListenAddresses.Network(["http://0.0.0.0:5267", "http://[::]:5267"], Lan).Should().Equal("http://192.168.0.102:5267");
            ListenAddresses.Network(["http://localhost:5267"], Lan).Should().BeEmpty();
            ListenAddresses.Local(["http://0.0.0.0:5267", "http://[::]:5267"], Lan).Should().Equal("http://localhost:5267");
        }

        [Fact]
        public void HttpForThisComputer_HttpsForPhones()
        {
            string[] listening = ["http://localhost:5267", "https://0.0.0.0:5268"];

            ListenAddresses.Local(listening, Lan).Should().Equal("http://localhost:5267");
            ListenAddresses.Network(listening, Lan).Should().Equal("https://192.168.0.102:5268");
            ListenAddresses.Describe(listening, Lan).Should().Contain("Admin panel:            http://localhost:5267/admin/")
                .And.Contain("Phone (same network):   https://192.168.0.102:5268")
                .And.NotContain("https://localhost");
        }

        [Fact]
        public void WhenHttpAndHttpsBothReachTheLan_DevicesGetOnlyHttps()
        {
            string[] listening = ["http://0.0.0.0:5267", "https://0.0.0.0:5268"];

            ListenAddresses.Network(listening, Lan).Should().Equal("https://192.168.0.102:5268");
            ListenAddresses.Describe(listening, Lan).Should().Contain("Phone (same network):   https://192.168.0.102:5268")
                .And.NotContain("http://192.168.0.102:5267");
        }

        [Fact]
        public void HttpsOnLoopback_IsNotThePanels()
        {
            ListenAddresses.Local(["https://localhost:5268", "https://127.0.0.1:5268"], Lan).Should().BeEmpty();
        }

        [Fact]
        public void Lan_HasNoLoopbackOrSelfAssignedAddresses()
        {
            ListenAddresses.Lan().Should().NotContain(a => IPAddress.IsLoopback(a) || a.ToString().StartsWith("169.254.", StringComparison.Ordinal));
        }
    }
}
