using System.Globalization;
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
public sealed record DeskSettings(
    int Port,
    Uri? LibreHardwareMonitorDataUrl,
    double HttpLeaseSeconds,
    bool UsbAutoForward,
    string AdbPath,
    bool LogsToFile,
    string NetworkAdapter = "")
{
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
        NetworkAdapter: "");

    private const double DemandSeconds = 30;

    /// <summary>
    /// "Server": { "Port" }, "LibreHardwareMonitor": { "DataUrl" }, "Demand": { "HttpLeaseSeconds" },
    /// "Usb": { "AutoForward", "AdbPath" }, "Logs": { "WriteToFile" }, "Network": { "Adapter" }. Other sections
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

        problems = errors;
        var networkAdapter = configuration["Network:Adapter"] ?? fallback.NetworkAdapter;

        return new DeskSettings(port, dataUrl, lease, usb, adbPath.Trim(), logsToFile, networkAdapter.Trim());
    }

    public static bool IsHttpUrl(string text, out Uri url) =>
        Uri.TryCreate(text, UriKind.Absolute, out url!) && (url.Scheme == Uri.UriSchemeHttp || url.Scheme == Uri.UriSchemeHttps);
}
