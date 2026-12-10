using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace DeskDash.Server.Hosting;

/// <summary>The port the server listens on, from its addresses ("http://0.0.0.0:5267" → 5267).</summary>
public static class ServerPort
{
    /// <summary>Null until the server has started, or when it reports no address (the in-memory test server).</summary>
    public static int? Of(IServer server)
    {
        var addresses = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
        foreach (var address in addresses)
        {
            // "+" and "*" mean every card, as 0.0.0.0 does; Uri does not take them as host names.
            if (Uri.TryCreate(address.Replace("://+:", "://0.0.0.0:").Replace("://*:", "://0.0.0.0:"), UriKind.Absolute, out var uri) && uri.Port > 0)
            {
                return uri.Port;
            }
        }

        return null;
    }
}
