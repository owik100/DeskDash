using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The ports the server listens on, from its addresses ("http://localhost:5267" → 5267, "https://0.0.0.0:5268" → 5268).
/// </summary>
public static class ServerPort
{
    /// <summary>
    /// The plain HTTP port: the admin panel's and the tray's. Null until the server has started, or when it reports no
    /// address (the in-memory test server). With only HTTPS addresses (--urls), the first one's.
    /// </summary>
    public static int? Of(IServer server) => Find(server, Uri.UriSchemeHttp) ?? Find(server, null);

    /// <summary>
    /// The HTTPS port phones connect to, also on a USB cable. Null before the server has started, or when it listens on
    /// plain HTTP only (--urls with http addresses): then <see cref="Of"/>'s port takes the phones.
    /// </summary>
    public static int? SecureOf(IServer server) => Find(server, Uri.UriSchemeHttps);

    /// <summary>The port phones reach: <see cref="SecureOf"/>, else <see cref="Of"/>.</summary>
    public static int? ForPhones(IServer server) => SecureOf(server) ?? Of(server);

    private static int? Find(IServer server, string? scheme)
    {
        var addresses = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
        foreach (var address in addresses)
        {
            // "+" and "*" mean every card, as 0.0.0.0 does; Uri does not take them as host names.
            if (Uri.TryCreate(address.Replace("://+:", "://0.0.0.0:").Replace("://*:", "://0.0.0.0:"), UriKind.Absolute, out var uri) &&
                uri.Port > 0 && (scheme is null || uri.Scheme == scheme))
            {
                return uri.Port;
            }
        }

        return null;
    }
}
