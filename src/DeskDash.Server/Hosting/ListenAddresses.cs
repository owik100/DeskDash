using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using DeskDash.Server.Api.Admin;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The addresses to type in, for the startup log: "https://0.0.0.0:5268" means every network card, which is not
/// something a phone can connect to, so it is shown as this computer's addresses in the LAN. Plain HTTP is the
/// computer's own (the panel at localhost); HTTPS is the phones'.
/// </summary>
public static class ListenAddresses
{
    /// <summary>
    /// The text for the log: one line for this computer, one per LAN address. Never the admin key: the log goes to
    /// files that people attach to bug reports (see <see cref="AdminKeyLink"/> for the console).
    /// <paramref name="listening"/>: as the server reports them ("http://localhost:5267", "https://0.0.0.0:5268", "http://[::]:5267").
    /// </summary>
    public static string Describe(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan)
    {
        var (local, network) = Split(listening, lan);
        network = DeviceAddresses(network);
        var lines = new List<string> { "DeskDash server is running." };
        lines.AddRange(local.Select(a => $"  This computer:          {a}"));
        if (local.Count > 0)
        {
            lines.Add($"  Admin panel:            {local[0]}{AdminPanel.Route}/");
        }

        if (network.Count > 0)
        {
            lines.AddRange(network.Select(a => $"  Phone (same network):   {a}"));
        }
        else
        {
            lines.Add("  Phones can't connect: the server listens on this computer only (--urls or ASPNETCORE_URLS).");
        }

        return string.Join(Environment.NewLine, lines);
    }

    /// <summary>
    /// The admin panel's link with the key, which gives a browser the key (see AdminKey), for the console only; null
    /// when the server reports no address on this computer.
    /// </summary>
    public static string? AdminKeyLink(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan, string adminKey)
    {
        var local = Split(listening, lan).Local;
        if (local.Count == 0)
        {
            return null;
        }

        var panel = $"{local[0]}{AdminPanel.Route}/";
        return $"  Admin panel with key:   {panel}?{AdminKey.QueryName}={adminKey}  (open once in your browser, then {panel} works)";
    }

    /// <summary>
    /// The addresses a phone in the same network can connect to ("https://192.168.0.102:5268"; plain HTTP too while
    /// development allows it, or --urls gives it), for the admin status. Empty when the server listens on this computer only.
    /// </summary>
    public static IReadOnlyList<string> Network(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan) =>
        DeviceAddresses(Split(listening, lan).Network);

    /// <summary>
    /// The addresses devices (phones, browsers) use: HTTPS when the server has any, never the panel's plain HTTP port
    /// beside it; plain HTTP only when --urls gives no HTTPS address at all.
    /// </summary>
    private static List<string> DeviceAddresses(List<string> network)
    {
        var secure = network.Where(a => a.StartsWith("https://", StringComparison.OrdinalIgnoreCase)).ToList();
        return secure.Count > 0 ? secure : network;
    }

    /// <summary>
    /// The addresses for a browser on this computer ("http://localhost:5267"), for the admin status and the panel's
    /// link. Plain HTTP only: the panel does not answer over HTTPS (see AdminGuard).
    /// </summary>
    public static IReadOnlyList<string> Local(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan) =>
        Split(listening, lan).Local;

    private static (List<string> Local, List<string> Network) Split(IEnumerable<string> listening, IReadOnlyList<IPAddress> lan)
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
            var http = uri.Scheme == Uri.UriSchemeHttp;
            if (host is "0.0.0.0" or "::")
            {
                if (http)
                {
                    local.Add($"{uri.Scheme}://localhost:{uri.Port}");
                }

                network.AddRange(lan.Select(ip => $"{uri.Scheme}://{ip}:{uri.Port}"));
            }
            else if (host is "localhost" || (IPAddress.TryParse(host, out var ip) && IPAddress.IsLoopback(ip)))
            {
                if (http)
                {
                    local.Add($"{uri.Scheme}://localhost:{uri.Port}");
                }
            }
            else
            {
                network.Add(address);
            }
        }

        return (local.Distinct().ToList(), network.Distinct().ToList());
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
