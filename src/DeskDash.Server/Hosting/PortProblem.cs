using System.Net.Sockets;
using Microsoft.AspNetCore.Connections;

namespace DeskDash.Server.Hosting;

/// <summary>Whether the server stopped at start because it could not listen on its port.</summary>
public static class PortProblem
{
    /// <summary>
    /// True when <paramref name="exception"/> (or one inside it) says the port is in use, or that Windows does not
    /// let this program listen on it (a port in a range Windows reserved, e.g. for Hyper-V, gives "access denied").
    /// </summary>
    public static bool IsPortUnavailable(Exception exception)
    {
        for (Exception? e = exception; e is not null; e = e.InnerException)
        {
            if (e is AddressInUseException or SocketException { SocketErrorCode: SocketError.AddressAlreadyInUse or SocketError.AccessDenied })
            {
                return true;
            }
        }

        return false;
    }
}
