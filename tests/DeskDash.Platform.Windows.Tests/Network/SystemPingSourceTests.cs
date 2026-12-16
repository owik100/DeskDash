using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using DeskDash.Platform.Windows.Network;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Network
{
    /// <summary>Pings only this computer (127.0.0.1); names are "looked up" by a stand-in, so nothing goes out.</summary>
    public class SystemPingSourceTests
    {
        private static readonly TimeSpan Timeout = TimeSpan.FromMilliseconds(300);

        private int _lookups;

        private SystemPingSource Source(Func<string, Task<IPAddress[]>> lookup) =>
            new(host =>
            {
                _lookups++;
                return lookup(host);
            });

        private static Task<IPAddress[]> ThisComputer(string host) => Task.FromResult(new[] { IPAddress.Loopback });

        [Fact]
        public void This_Computer_Answers_AtOnce_WithoutALookup()
        {
            var time = Source(ThisComputer).Send("127.0.0.1", TimeSpan.FromSeconds(1));

            time.Should().NotBeNull().And.BeLessThan(100);
            _lookups.Should().Be(0);
        }

        [Fact]
        public void A_Name_IsLookedUpOnce_ThenItsAddressIsPinged()
        {
            var source = Source(ThisComputer);

            source.Send("my-pc.local", TimeSpan.FromSeconds(1)).Should().NotBeNull();
            source.Send("my-pc.local", TimeSpan.FromSeconds(1)).Should().NotBeNull();

            _lookups.Should().Be(1);
        }

        [Fact]
        public void A_Lookup_That_Hangs_GivesNoAnswer_WithinTheTimeout_AndIsWaitedFor_NotStartedAgain()
        {
            var never = new TaskCompletionSource<IPAddress[]>();
            var source = Source(_ => never.Task);

            var watch = Stopwatch.StartNew();
            source.Send("slow.example", Timeout).Should().BeNull();
            source.Send("slow.example", Timeout).Should().BeNull();

            watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(2), "Windows may try a dead DNS server for 10 s; the ping waits only its timeout");
            _lookups.Should().Be(1, "the lookup still running is waited for again");
        }

        [Fact]
        public void A_Name_That_Cannot_Be_Found_GivesNoAnswer_InsteadOfThrowing()
        {
            Source(_ => Task.FromException<IPAddress[]>(new SocketException((int)SocketError.HostNotFound)))
                .Send("nothing.invalid", Timeout).Should().BeNull();
            Source(_ => throw new ArgumentException("bad name")).Send("bad", Timeout).Should().BeNull();
        }
    }
}
