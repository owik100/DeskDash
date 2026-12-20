using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using DeskDash.Platform.Windows.Hardware;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The settings the server uses, read from the configuration (appsettings.json, settings.json, environment,
/// command line). A value that can't be used is reported in <see cref="Read"/>'s problems and the fallback's value
/// is used instead, so a typo in settings.json never stops the server.
/// </summary>
/// <param name="LibreHardwareMonitorDataUrl">Null: the LibreHardwareMonitor web server is turned off ("DataUrl": "").</param>
/// <param name="UsbAutoForward">Phones on a USB cable are set up automatically (adb reverse); see UsbForwarder.</param>
/// <param name="AdbPath">The adb program or its folder; "" finds it (PATH, Android SDK).</param>
/// <param name="LogsToFile">The log goes to logs\ in the data folder too (see FileLoggerProvider).</param>
/// <param name="NetworkAdapter">The id of the network card net.down and net.up measure; "" adds up the connected physical ones.</param>
/// <param name="PingHost">The host net.ping.time pings (a name or an IP address); "" turns the ping off.</param>
/// <param name="CpuFan">The SensorId of the motherboard fan cpu.fan reads (LibreHardwareMonitor app); "" takes only one named "CPU".</param>
/// <param name="SecurePort">The HTTPS port phones connect to, on every network card; <see cref="Port"/> is plain HTTP for this computer only.</param>
/// <param name="DevHttp">
/// Development only: <see cref="Port"/> also takes phones in the network, unencrypted, for the app in Expo Go (which
/// can't pin the certificate). Read only in the Development environment (appsettings.Development.json); never in the panel.
/// </param>
/// <param name="BrowserEnabled">Dashboard in a web browser (iPhone, computers); off by default: its endpoints answer 404.</param>
public sealed record DeskSettings(
    int Port,
    Uri? LibreHardwareMonitorDataUrl,
    double HttpLeaseSeconds,
    bool UsbAutoForward,
    string AdbPath,
    bool LogsToFile,
    string NetworkAdapter = "",
    string PingHost = DeskSettings.DefaultPingHost,
    string CpuFan = "",
    int SecurePort = UserData.DefaultSecurePort,
    bool DevHttp = false,
    bool BrowserEnabled = false)
{
    /// <summary>Cloudflare's public DNS: answers pings from anywhere, quickly.</summary>
    public const string DefaultPingHost = "1.1.1.1";

    /// <summary>
    /// The longest HTTP lease, an hour: a lease only keeps sources awake between polls, and a much larger number
    /// would overflow the server's clock arithmetic and keep it from starting.
    /// </summary>
    public const double MaxHttpLeaseSeconds = 3600;

    /// <summary>What the server uses when nothing is set.</summary>
    public static DeskSettings Defaults { get; } = new(
        UserData.DefaultPort,
        LhmWebSensors.DefaultDataUrl,
        DemandSeconds,
        UsbAutoForward: false,
        AdbPath: "",
        LogsToFile: true,
        NetworkAdapter: "",
        PingHost: DefaultPingHost);

    private const double DemandSeconds = 30;

    /// <summary>
    /// "Server": { "Port", "SecurePort", "DevHttp" }, "LibreHardwareMonitor": { "DataUrl", "CpuFan" }, "Demand": { "HttpLeaseSeconds" },
    /// "Usb": { "AutoForward", "AdbPath" }, "Logs": { "WriteToFile" }, "Network": { "Adapter", "PingHost" }. Other sections
    /// are not read here; an old settings.json with "Thresholds" (now set per widget in the dashboards) still works,
    /// the section is simply not used.
    /// </summary>
    /// <param name="fallback">Used for every value that is missing or can't be used.</param>
    public static DeskSettings Read(IConfiguration configuration, DeskSettings fallback, out IReadOnlyList<string> problems)
    {
        var errors = new List<string>();

        var port = fallback.Port;
        if (configuration["Server:Port"] is { } portText)
        {
            if (int.TryParse(portText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var p) && p is >= 1 and <= 65535)
            {
                port = p;
            }
            else
            {
                errors.Add($"Server.Port must be a whole number between 1 and 65535, not '{portText}'; using {port}.");
            }
        }

        var securePort = fallback.SecurePort;
        if (configuration["Server:SecurePort"] is { } securePortText)
        {
            if (int.TryParse(securePortText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var p) && p is >= 1 and <= 65535)
            {
                securePort = p;
            }
            else
            {
                errors.Add($"Server.SecurePort must be a whole number between 1 and 65535, not '{securePortText}'; using {securePort}.");
            }
        }

        if (securePort == port)
        {
            var other = port < 65535 ? port + 1 : port - 1;
            errors.Add($"Server.SecurePort must differ from Server.Port ({port}); using {other}.");
            securePort = other;
        }

        var devHttp = fallback.DevHttp;
        if (configuration["Server:DevHttp"] is { } devText)
        {
            if (bool.TryParse(devText, out var on))
            {
                devHttp = on;
            }
            else
            {
                errors.Add($"Server.DevHttp must be true or false, not '{devText}'; using {(devHttp ? "true" : "false")}.");
            }
        }

        var dataUrl = fallback.LibreHardwareMonitorDataUrl;
        if (configuration["LibreHardwareMonitor:DataUrl"] is { } urlText)
        {
            if (urlText.Length == 0)
            {
                dataUrl = null;
            }
            else if (IsHttpUrl(urlText, out var url))
            {
                dataUrl = url;
            }
            else
            {
                errors.Add($"LibreHardwareMonitor.DataUrl must be an http(s) address, or empty to turn it off, not '{urlText}'.");
            }
        }

        var cpuFan = configuration["LibreHardwareMonitor:CpuFan"] ?? fallback.CpuFan;

        var lease = fallback.HttpLeaseSeconds;
        if (configuration["Demand:HttpLeaseSeconds"] is { } leaseText)
        {
            if (double.TryParse(leaseText, NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds) && seconds > 0 && seconds <= MaxHttpLeaseSeconds)
            {
                lease = seconds;
            }
            else
            {
                errors.Add($"Demand.HttpLeaseSeconds must be a number above 0, at most {MaxHttpLeaseSeconds}, not '{leaseText}'; using {lease}.");
            }
        }

        var usb = fallback.UsbAutoForward;
        if (configuration["Usb:AutoForward"] is { } usbText)
        {
            if (bool.TryParse(usbText, out var on))
            {
                usb = on;
            }
            else
            {
                errors.Add($"Usb.AutoForward must be true or false, not '{usbText}'; using {(usb ? "true" : "false")}.");
            }
        }

        var adbPath = configuration["Usb:AdbPath"] ?? fallback.AdbPath;

        var logsToFile = fallback.LogsToFile;
        if (configuration["Logs:WriteToFile"] is { } logsText)
        {
            if (bool.TryParse(logsText, out var on))
            {
                logsToFile = on;
            }
            else
            {
                errors.Add($"Logs.WriteToFile must be true or false, not '{logsText}'; using {(logsToFile ? "true" : "false")}.");
            }
        }

        var browserEnabled = fallback.BrowserEnabled;
        if (configuration["Browser:Enabled"] is { } browserText)
        {
            if (bool.TryParse(browserText, out var on))
            {
                browserEnabled = on;
            }
            else
            {
                errors.Add($"Browser.Enabled must be true or false, not '{browserText}'; using {(browserEnabled ? "true" : "false")}.");
            }
        }

        var networkAdapter = configuration["Network:Adapter"] ?? fallback.NetworkAdapter;

        var pingHost = fallback.PingHost;
        if (configuration["Network:PingHost"] is { } hostText)
        {
            if (hostText.Trim().Length == 0 || IsPingHost(hostText.Trim()))
            {
                pingHost = hostText.Trim();
            }
            else
            {
                errors.Add($"Network.PingHost must be a host name or an IP address, or empty to turn the ping off, not '{hostText}'; using '{pingHost}'.");
            }
        }

        problems = errors;
        return new DeskSettings(port, dataUrl, lease, usb, adbPath.Trim(), logsToFile, networkAdapter.Trim(), pingHost, cpuFan.Trim(), securePort, devHttp, browserEnabled);
    }

    /// <summary>
    /// A host name ("router.local", "my_pc": letters, digits, "-" and "_", no "-" at either end of a part), an IPv4
    /// address, or an IPv6 one without a zone ("%12") or brackets; not an address with a scheme, a port or a path. The
    /// panel checks the same (web/admin/src/settings-form.ts isPingHost), so it never refuses what the server takes.
    /// </summary>
    public static bool IsPingHost(string text) =>
        text.Length is > 0 and <= 253 &&
        (text.Contains(':')
            ? Ipv6Text.IsMatch(text) && IPAddress.TryParse(text, out var address) && address.AddressFamily == AddressFamily.InterNetworkV6
            : HostName.IsMatch(text));

    private static readonly Regex HostName = new(
        @"^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?)*\.?\z",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private static readonly Regex Ipv6Text = new(@"^[0-9a-f:.]+\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    public static bool IsHttpUrl(string text, out Uri url) =>
        Uri.TryCreate(text, UriKind.Absolute, out url!) && (url.Scheme == Uri.UriSchemeHttp || url.Scheme == Uri.UriSchemeHttps);
}
