using System.Net.Sockets;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.AspNetCore.Connections;
using Xunit;

namespace DeskDash.Server.Tests.Api
{
    public class PortProblemTests
    {
        [Fact]
        public void PortInUse_AsKestrelReportsIt_IsAPortProblem()
        {
            var kestrel = new IOException("Failed to bind to address http://0.0.0.0:5267: address already in use.",
                new AddressInUseException("Only one usage of each socket address is normally permitted."));

            PortProblem.IsPortUnavailable(kestrel).Should().BeTrue();
        }

        [Theory]
        [InlineData(SocketError.AddressAlreadyInUse)]
        [InlineData(SocketError.AccessDenied)] // a port in a range Windows reserved (Hyper-V)
        public void ASocketThatCantBeOpened_IsAPortProblem(SocketError error)
        {
            PortProblem.IsPortUnavailable(new IOException("Failed to bind", new SocketException((int)error))).Should().BeTrue();
        }

        [Fact]
        public void OtherFailures_AreNot()
        {
            PortProblem.IsPortUnavailable(new InvalidOperationException("Something else")).Should().BeFalse();
            PortProblem.IsPortUnavailable(new IOException("Disk full", new SocketException((int)SocketError.TimedOut))).Should().BeFalse();
        }
    }
}
