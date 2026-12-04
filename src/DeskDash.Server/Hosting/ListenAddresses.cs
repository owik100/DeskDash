using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The addresses to type in, for the startup log: "http://0.0.0.0:5267" means every network card, which is not
/// something a phone can connect to, so it is shown as localhost plus this computer's addresses in the LAN.
/// </summary>
public static class ListenAddresses
{
    /// <summary>
    /// The text for the log: one line for this computer, one per LAN address.
    /// <paramref name="listening"/>: as the server reports them ("http://0.0.0.0:5267", "http://localhost:5267", "http://[::]:5267").
    /// </summary>
    public static string Describe(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan)
    {
        var local = new List<string>();
        var network = new List<string>();
        foreach (var address in listening)
        {
            if (!Uri.TryCreate(address.Replace("://+:", "://0.0.0.0:").Replace("://*:", "://0.0.0.0:"), UriKind.Absolute, out var uri))
            {
                local.Add(address);
                continue;
            }

            var host = uri.Host.Trim('[', ']');
            if (host is "0.0.0.0" or "::")
            {
                local.Add($"{uri.Scheme}://localhost:{uri.Port}");
                network.AddRange(lan.Select(ip => $"{uri.Scheme}://{ip}:{uri.Port}"));
            }
            else if (host is "localhost" || (IPAddress.TryParse(host, out var ip) && IPAddress.IsLoopback(ip)))
            {
                local.Add($"{uri.Scheme}://localhost:{uri.Port}");
            }
            else
            {
                network.Add(address);
            }
        }

        var lines = new List<string> { "DeskDash server is running." };
        lines.AddRange(local.Distinct().Select(a => $"  This computer:          {a}"));
        if (local.Count > 0)
        {
            lines.Add($"  Admin panel:            {local[0]}{AdminPanel.Route}");
        }

        if (network.Count > 0)
        {
            lines.AddRange(network.Distinct().Select(a => $"  Phone (same network):   {a}"));
        }
        else
        {
            lines.Add("  Phones can't connect: the server listens on this computer only (--urls or ASPNETCORE_URLS).");
        }

        return string.Join(Environment.NewLine, lines);
    }

    /// <summary>
    /// This computer's IPv4 addresses in the LAN: network cards that are up, not loopback or tunnels, without
    /// self-assigned 169.254.x.x addresses. Cards with a gateway (the real Wi-Fi or Ethernet) come first; virtual
    /// switches (Hyper-V, WSL, VirtualBox) usually have none and are left out when a card with a gateway exists.
    /// </summary>
    public static IReadOnlyList<IPAddress> Lan()
    {
        try
        {
            var cards = NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up &&
                            n.NetworkInterfaceType is not (NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel))
                .Select(n => (Properties: n.GetIPProperties(), Card: n))
                .Select(n => (
                    HasGateway: n.Properties.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)),
                    Addresses: n.Properties.UnicastAddresses
                        .Select(u => u.Address)
                        .Where(a => a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a) && !IsSelfAssigned(a))
                        .ToList()))
                .Where(n => n.Addresses.Count > 0)
                .ToList();

            var preferred = cards.Any(c => c.HasGateway) ? cards.Where(c => c.HasGateway) : cards;
            return preferred.SelectMany(c => c.Addresses).Distinct().ToList();
        }
        catch (NetworkInformationException)
        {
            return [];
        }
    }

    private static bool IsSelfAssigned(IPAddress address)
    {
        var bytes = address.GetAddressBytes();
        return bytes[0] == 169 && bytes[1] == 254;
    }
}
