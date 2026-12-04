using System.Globalization;
using DeskDash.Core.Data;
using DeskDash.Platform.Windows.Hardware;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The settings the server uses, read from the configuration (appsettings.json, settings.json, environment,
/// command line). A value that can't be used is reported in <see cref="Read"/>'s problems and the fallback's value
/// is used instead, so a typo in settings.json never stops the server.
/// </summary>
/// <param name="LibreHardwareMonitorDataUrl">Null: the LibreHardwareMonitor web server is turned off ("DataUrl": "").</param>
public sealed record DeskSettings(
    int Port,
    Uri? LibreHardwareMonitorDataUrl,
    IReadOnlyDictionary<string, Threshold> Thresholds,
    double HttpLeaseSeconds)
{
    /// <summary>What the server uses when nothing is set.</summary>
    public static DeskSettings Defaults { get; } = new(
        UserData.DefaultPort,
        LhmWebSensors.DefaultDataUrl,
        new Dictionary<string, Threshold>(StringComparer.Ordinal),
        DemandSeconds);

    /// <summary>The value of a threshold that is turned off.</summary>
    public const string ThresholdOff = "off";

    private const double DemandSeconds = 30;

    /// <summary>
    /// "Server": { "Port" }, "LibreHardwareMonitor": { "DataUrl" }, "Demand": { "HttpLeaseSeconds" },
    /// "Thresholds": { "cpu.usage": { "Warning": 80, "Critical": 95, "WarningColor": "#f59e0b", "CriticalColor": "rose",
    /// "Blink": false }, "cpu.temp": "off" }; the colors and Blink are optional. A threshold set to "off" removes one
    /// from an earlier layer, e.g. a default of appsettings.json (null can not: it is read as not set).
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
            if (double.TryParse(leaseText, NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds) && seconds > 0 && double.IsFinite(seconds))
            {
                lease = seconds;
            }
            else
            {
                errors.Add($"Demand.HttpLeaseSeconds must be a number above 0, not '{leaseText}'; using {lease}.");
            }
        }

        var thresholds = new Dictionary<string, Threshold>(StringComparer.Ordinal);
        foreach (var section in configuration.GetSection("Thresholds").GetChildren())
        {
            // "off": no threshold for this key, whatever an earlier layer says.
            if (section.Value is { } text)
            {
                if (!string.Equals(text, ThresholdOff, StringComparison.OrdinalIgnoreCase))
                {
                    errors.Add($"Thresholds.{section.Key} must be {{ \"Warning\": 80, \"Critical\": 95 }} or \"off\", not '{text}'.");
                }

                continue;
            }

            var warning = Number(section["Warning"]);
            var critical = Number(section["Critical"]);
            if (warning is null || critical is null)
            {
                errors.Add($"Thresholds.{section.Key} needs Warning and Critical as numbers.");
            }
            else if (warning > critical)
            {
                errors.Add($"Thresholds.{section.Key}: Warning ({Format(warning.Value)}) must not be above Critical ({Format(critical.Value)}).");
            }
            else
            {
                thresholds[section.Key] = new Threshold(
                    warning.Value,
                    critical.Value,
                    Color(section, "WarningColor", errors),
                    Color(section, "CriticalColor", errors),
                    Blink(section, errors));
                continue;
            }

            if (fallback.Thresholds.TryGetValue(section.Key, out var previous))
            {
                thresholds[section.Key] = previous;
            }
        }

        problems = errors;
        return new DeskSettings(port, dataUrl, thresholds, lease);
    }

    /// <summary>Whether two settings apply the same values (records compare dictionaries by reference).</summary>
    public bool SameAs(DeskSettings other) =>
        Port == other.Port &&
        LibreHardwareMonitorDataUrl == other.LibreHardwareMonitorDataUrl &&
        HttpLeaseSeconds.Equals(other.HttpLeaseSeconds) &&
        SameThresholds(other.Thresholds);

    public bool SameThresholds(IReadOnlyDictionary<string, Threshold> other) =>
        Thresholds.Count == other.Count &&
        Thresholds.All(t => other.TryGetValue(t.Key, out var o) && o == t.Value);

    public static bool IsHttpUrl(string text, out Uri url) =>
        Uri.TryCreate(text, UriKind.Absolute, out url!) && (url.Scheme == Uri.UriSchemeHttp || url.Scheme == Uri.UriSchemeHttps);

    private static string? Color(IConfigurationSection threshold, string name, List<string> errors)
    {
        var text = threshold[name];
        if (string.IsNullOrEmpty(text) || Threshold.IsColor(text))
        {
            return string.IsNullOrEmpty(text) ? null : text;
        }

        errors.Add($"Thresholds.{threshold.Key}.{name} must be a palette name like \"rose\" or a #hex color, not '{text}'; using the theme's.");
        return null;
    }

    private static bool Blink(IConfigurationSection threshold, List<string> errors)
    {
        var text = threshold["Blink"];
        if (text is null)
        {
            return true;
        }

        if (bool.TryParse(text, out var blink))
        {
            return blink;
        }

        errors.Add($"Thresholds.{threshold.Key}.Blink must be true or false, not '{text}'; blinking.");
        return true;
    }

    private static double? Number(string? text) =>
        double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && double.IsFinite(value) ? value : null;

    private static string Format(double value) => value.ToString(CultureInfo.InvariantCulture);
}
