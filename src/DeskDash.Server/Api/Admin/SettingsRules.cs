using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Server.Hosting;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Checks the body of PUT /api/admin/settings before anything is written, so a typo in the panel can't put a value
/// into settings.json that the server can't use. Every section is optional (left out: unchanged); names are compared
/// ignoring case, as the server reads them; a name the server doesn't know is refused, so a typo isn't lost silently.
/// <code>
/// { "server": { "port": 5267 }, "libreHardwareMonitor": { "dataUrl": "" },
///   "thresholds": { "cpu.usage": { "warning": 80, "critical": 95, "warningColor": "#f59e0b", "blink": true } },
///   "demand": { "httpLeaseSeconds": 30 } }
/// </code>
/// </summary>
public static class SettingsRules
{
    public const string Server = "Server";
    public const string Port = "Port";
    public const string LibreHardwareMonitor = "LibreHardwareMonitor";
    public const string DataUrl = "DataUrl";
    public const string Thresholds = "Thresholds";
    public const string Warning = "Warning";
    public const string Critical = "Critical";
    public const string WarningColor = "WarningColor";
    public const string CriticalColor = "CriticalColor";
    public const string Blink = "Blink";

    /// <summary>Fields of one threshold; the levels are required, the rest optional (null: not set).</summary>
    public static readonly string[] ThresholdFields = [Warning, Critical, WarningColor, CriticalColor, Blink];
    public const string Demand = "Demand";
    public const string HttpLeaseSeconds = "HttpLeaseSeconds";

    private static readonly Dictionary<string, string[]> Sections = new(StringComparer.OrdinalIgnoreCase)
    {
        [Server] = [Port],
        [LibreHardwareMonitor] = [DataUrl],
        [Thresholds] = [],
        [Demand] = [HttpLeaseSeconds],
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
            else if (fields.Length > 0)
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

        if (Section(settings, Demand) is { } demand && Has(demand, HttpLeaseSeconds) &&
            !(Get(demand, HttpLeaseSeconds) is { } lease && IsNumber(lease, out var seconds) && seconds > 0))
        {
            errors.Add("Demand.HttpLeaseSeconds must be a number above 0.");
        }

        if (Section(settings, Thresholds) is { } thresholds)
        {
            foreach (var (key, value) in thresholds)
            {
                ValidateThreshold(key, value, errors);
            }
        }

        return errors;
    }

    /// <summary>The section's object, found ignoring case; null when it is missing or not an object.</summary>
    public static JsonObject? Section(JsonObject settings, string name) => Get(settings, name) as JsonObject;

    public static JsonNode? Get(JsonObject obj, string name) =>
        obj.FirstOrDefault(p => string.Equals(p.Key, name, StringComparison.OrdinalIgnoreCase)).Value;

    public static bool Has(JsonObject obj, string name) =>
        obj.Any(p => string.Equals(p.Key, name, StringComparison.OrdinalIgnoreCase));

    private static void ValidateThreshold(string key, JsonNode? value, List<string> errors)
    {
        if (!DataKeys.IsValidKey(key))
        {
            errors.Add($"Thresholds: '{key}' is not a data key like 'cpu.usage'.");
            return;
        }

        if (value is not JsonObject threshold)
        {
            errors.Add($"Thresholds.{key} must be an object {{ \"warning\": 80, \"critical\": 95 }}.");
            return;
        }

        errors.AddRange(UnknownFields($"Thresholds.{key}", threshold, ThresholdFields));
        foreach (var name in new[] { WarningColor, CriticalColor })
        {
            if (Get(threshold, name) is { } color &&
                !(color.GetValueKind() == JsonValueKind.String && Threshold.IsColor(color.GetValue<string>())))
            {
                errors.Add($"Thresholds.{key}.{name} must be a palette name like \"rose\" or a #hex color, or null.");
            }
        }

        if (Get(threshold, Blink) is { } blink && blink.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
        {
            errors.Add($"Thresholds.{key}.{Blink} must be true or false.");
        }

        double? warning = null, critical = null;
        foreach (var name in new[] { Warning, Critical })
        {
            if (Get(threshold, name) is { } limit && IsNumber(limit, out var number))
            {
                if (name == Warning)
                {
                    warning = number;
                }
                else
                {
                    critical = number;
                }
            }
            else
            {
                errors.Add($"Thresholds.{key}.{name} must be a number.");
            }
        }

        if (warning > critical)
        {
            errors.Add($"Thresholds.{key}: Warning ({Format(warning.Value)}) must not be above Critical ({Format(critical!.Value)}).");
        }
    }

    private static IEnumerable<string> UnknownFields(string section, JsonObject obj, string[] known) =>
        obj.Where(p => !known.Contains(p.Key, StringComparer.OrdinalIgnoreCase))
            .Select(p => $"Unknown setting '{section}.{p.Key}'; known: {string.Join(", ", known)}.");

    private static string Canonical(string name) => Sections.Keys.First(k => string.Equals(k, name, StringComparison.OrdinalIgnoreCase));

    private static string Format(double value) => value.ToString(CultureInfo.InvariantCulture);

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
