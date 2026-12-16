using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows.Network;

/// <summary>
/// Pings with .NET's <see cref="Ping"/> (ICMP echo through the system, no administrator rights). A name is looked up
/// once and its address kept until a ping to it goes unanswered (then it is looked up again, in case it moved). The
/// lookup waits at most the ping's timeout: Windows may try a DNS server that is down for about 10 seconds, and the
/// provider asks once a second. A lookup still running is waited for again on the next ping instead of a new one.
/// Called by one thread at a time (the provider's collection loop).
/// </summary>
public sealed class SystemPingSource : IPingSource
{
    private readonly Func<string, Task<IPAddress[]>> _lookup;
    private string? _host;
    private Task<IPAddress[]>? _pending;
    private IPAddress? _address;

    public SystemPingSource()
        : this(Dns.GetHostAddressesAsync)
    {
    }

    /// <param name="lookup">Finds a name's addresses; tests give a stand-in.</param>
    public SystemPingSource(Func<string, Task<IPAddress[]>> lookup)
    {
        _lookup = lookup;
    }

    public double? Send(string host, TimeSpan timeout)
    {
        var address = AddressOf(host, timeout);
        if (address is null)
        {
            return null;
        }

        using var ping = new Ping();
        try
        {
            var reply = ping.Send(address, (int)timeout.TotalMilliseconds);
            if (reply.Status == IPStatus.Success)
            {
                return reply.RoundtripTime;
            }
        }
        catch (PingException)
        {
            // No network: no answer.
        }

        _address = null; // look the name up again next time
        return null;
    }

    private IPAddress? AddressOf(string host, TimeSpan timeout)
    {
        if (IPAddress.TryParse(host, out var given))
        {
            return given;
        }

        if (host != _host)
        {
            _host = host;
            _pending = null;
            _address = null;
        }

        if (_address is not null)
        {
            return _address;
        }

        try
        {
            _pending ??= _lookup(host);
            if (!_pending.Wait(timeout))
            {
                return null; // still looking: waited for again next time
            }

            var addresses = _pending.Result;
            _pending = null;
            // IPv4 first, as ping does on most home networks.
            _address = addresses.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork) ?? addresses.FirstOrDefault();
            return _address;
        }
        catch (Exception ex) when (ex is AggregateException or SocketException or ArgumentException)
        {
            _pending = null; // not found, or not a name: tried again next time
            return null;
        }
    }
}
