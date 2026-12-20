using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Server.Hosting;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Checks the body of PUT /api/admin/settings before anything is written, so a typo in the panel can't put a value
/// into settings.json that the server can't use. Every section is optional (left out: unchanged); names are compared
/// ignoring case, as the server reads them; a name the server doesn't know is refused, so a typo isn't lost silently.
/// <code>
/// { "server": { "port": 5267, "securePort": 5268 }, "libreHardwareMonitor": { "dataUrl": "" }, "demand": { "httpLeaseSeconds": 30 },
///   "usb": { "autoForward": false, "adbPath": "" }, "logs": { "writeToFile": true },
///   "network": { "adapter": "", "pingHost": "1.1.1.1" } }
/// </code>
/// "Server.DevHttp" is not here on purpose: development only, never set from the panel.
/// </summary>
public static class SettingsRules
{
    public const string Server = "Server";
    public const string Port = "Port";
    public const string SecurePort = "SecurePort";
    public const string LibreHardwareMonitor = "LibreHardwareMonitor";
    public const string DataUrl = "DataUrl";
    public const string CpuFan = "CpuFan";
    public const string Demand = "Demand";
    public const string HttpLeaseSeconds = "HttpLeaseSeconds";
    public const string Usb = "Usb";
    public const string AutoForward = "AutoForward";
    public const string AdbPath = "AdbPath";
    public const string Logs = "Logs";
    public const string WriteToFile = "WriteToFile";
    public const string Network = "Network";
    public const string Adapter = "Adapter";
    public const string PingHost = "PingHost";
    public const string Browser = "Browser";
    public const string Enabled = "Enabled";

    private static readonly Dictionary<string, string[]> Sections = new(StringComparer.OrdinalIgnoreCase)
    {
        [Server] = [Port, SecurePort],
        [LibreHardwareMonitor] = [DataUrl, CpuFan],
        [Demand] = [HttpLeaseSeconds],
        [Usb] = [AutoForward, AdbPath],
        [Logs] = [WriteToFile],
        [Network] = [Adapter, PingHost],
        [Browser] = [Enabled],
    };

    public static IReadOnlyList<string> Validate(JsonObject settings)
    {
        var errors = new List<string>();

        foreach (var (name, node) in settings)
        {
            if (!Sections.TryGetValue(name, out var fields))
            {
                errors.Add($"Unknown setting '{name}'; known: {string.Join(", ", Sections.Keys)}.");
            }
            else if (node is not JsonObject section)
            {
                errors.Add($"{Canonical(name)} must be an object {{ ... }}.");
            }
            else
            {
                errors.AddRange(UnknownFields(Canonical(name), section, fields));
            }
        }

        if (Section(settings, Server) is { } server)
        {
            if (Get(server, Port) is { } port && !(IsWholeNumber(port, out var p) && p is >= 1 and <= 65535))
            {
                errors.Add("Server.Port must be a whole number between 1 and 65535.");
            }

            if (Get(server, SecurePort) is { } securePort && !(IsWholeNumber(securePort, out var s) && s is >= 1 and <= 65535))
            {
                errors.Add("Server.SecurePort must be a whole number between 1 and 65535.");
            }
            else if (Get(server, Port) is { } both && IsWholeNumber(both, out var http) &&
                     Get(server, SecurePort) is { } secure && IsWholeNumber(secure, out var https) && http == https)
            {
                errors.Add("Server.SecurePort must differ from Server.Port.");
            }
        }

        if (Section(settings, LibreHardwareMonitor) is { } lhm && Has(lhm, DataUrl))
        {
            var url = Get(lhm, DataUrl);
            var text = url?.GetValueKind() == JsonValueKind.String ? url.GetValue<string>() : null;
            if (text is null || (text.Length > 0 && !DeskSettings.IsHttpUrl(text, out _)))
            {
                errors.Add("LibreHardwareMonitor.DataUrl must be an http(s) address, or empty to turn it off.");
            }
        }

        if (Section(settings, LibreHardwareMonitor) is { } fan && Has(fan, CpuFan) && Get(fan, CpuFan)?.GetValueKind() != JsonValueKind.String)
        {
            errors.Add("LibreHardwareMonitor.CpuFan must be text: a fan's id, or empty for automatic.");
        }

        if (Section(settings, Demand) is { } demand && Has(demand, HttpLeaseSeconds) &&
            !(Get(demand, HttpLeaseSeconds) is { } lease && IsNumber(lease, out var seconds) && seconds > 0 && seconds <= DeskSettings.MaxHttpLeaseSeconds))
        {
            errors.Add($"Demand.HttpLeaseSeconds must be a number above 0, at most {DeskSettings.MaxHttpLeaseSeconds}.");
        }

        if (Section(settings, Usb) is { } usb)
        {
            if (Has(usb, AutoForward) && Get(usb, AutoForward)?.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
            {
                errors.Add("Usb.AutoForward must be true or false.");
            }

            if (Has(usb, AdbPath) && Get(usb, AdbPath)?.GetValueKind() != JsonValueKind.String)
            {
                errors.Add("Usb.AdbPath must be text: the adb program or its folder, or empty to find it.");
            }
        }

        if (Section(settings, Network) is { } network && Has(network, Adapter) && Get(network, Adapter)?.GetValueKind() != JsonValueKind.String)
        {
            errors.Add("Network.Adapter must be text: a network card's id, or empty for automatic.");
        }

        if (Section(settings, Network) is { } ping && Has(ping, PingHost) &&
            !(Get(ping, PingHost) is { } host && host.GetValueKind() == JsonValueKind.String &&
              (host.GetValue<string>().Trim().Length == 0 || DeskSettings.IsPingHost(host.GetValue<string>().Trim()))))
        {
            errors.Add("Network.PingHost must be a host name or an IP address, or empty to turn the ping off.");
        }

        if (Section(settings, Logs) is { } logs && Has(logs, WriteToFile) &&
            Get(logs, WriteToFile)?.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
        {
            errors.Add("Logs.WriteToFile must be true or false.");
        }

        if (Section(settings, Browser) is { } browser && Has(browser, Enabled) &&
            Get(browser, Enabled)?.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
        {
            errors.Add("Browser.Enabled must be true or false.");
        }

        return errors;
    }

    /// <summary>The section's object, found ignoring case; null when it is missing or not an object.</summary>
    public static JsonObject? Section(JsonObject settings, string name) => Get(settings, name) as JsonObject;

    public static JsonNode? Get(JsonObject obj, string name) =>
        obj.FirstOrDefault(p => string.Equals(p.Key, name, StringComparison.OrdinalIgnoreCase)).Value;

    public static bool Has(JsonObject obj, string name) =>
        obj.Any(p => string.Equals(p.Key, name, StringComparison.OrdinalIgnoreCase));

    private static IEnumerable<string> UnknownFields(string section, JsonObject obj, string[] known) =>
        obj.Where(p => !known.Contains(p.Key, StringComparer.OrdinalIgnoreCase))
            .Select(p => $"Unknown setting '{section}.{p.Key}'; known: {string.Join(", ", known)}.");

    private static string Canonical(string name) => Sections.Keys.First(k => string.Equals(k, name, StringComparison.OrdinalIgnoreCase));

    private static bool IsNumber(JsonNode node, out double value)
    {
        value = 0;
        return node.GetValueKind() == JsonValueKind.Number && node.AsValue().TryGetValue(out value) && double.IsFinite(value);
    }

    private static bool IsWholeNumber(JsonNode node, out int value)
    {
        value = 0;
        return node.GetValueKind() == JsonValueKind.Number && node.AsValue().TryGetValue(out value);
    }
}
