using System.Globalization;
using System.Text.Json;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// Reads the data.json served by the LibreHardwareMonitor application (Options → Remote Web Server).
/// It is the sensor tree from the app's window: every node has "Text" and "Children"; sensor nodes also have
/// "SensorId" (e.g. "/intelcpu/0/temperature/16") and "Value" as display text in the app's culture
/// ("24,0 °C" on a Polish system, "24.0 °C" on an English one).
/// </summary>
internal static class LhmDataJson
{
    private const string TemperatureSegment = "/temperature/";

    /// <summary>The CPU temperature picked with <see cref="SensorSelection.CpuTemperature"/>, or null.</summary>
    /// <exception cref="JsonException">The document is not valid JSON.</exception>
    public static double? CpuTemperature(ReadOnlySpan<byte> json)
    {
        var reader = new Utf8JsonReader(json);
        using var document = JsonDocument.ParseValue(ref reader);
        return SensorSelection.CpuTemperature(CpuTemperatures(document.RootElement));
    }

    /// <summary>
    /// Temperature sensors of the first CPU in the tree ("/intelcpu/0", "/amdcpu/0", "/genericcpu/0"),
    /// in tree order. The motherboard, GPU and drive temperatures are left out.
    /// </summary>
    public static List<SensorReading> CpuTemperatures(JsonElement root)
    {
        var readings = new List<SensorReading>();
        string? cpu = null;

        var pending = new Stack<JsonElement>();
        pending.Push(root);
        while (pending.Count > 0)
        {
            var node = pending.Pop();
            if (node.ValueKind != JsonValueKind.Object)
            {
                continue;
            }

            if (String(node, "SensorId") is { } sensorId &&
                CpuOfTemperatureSensor(sensorId) is { } hardware &&
                (cpu ??= hardware) == hardware &&
                ParseValue(String(node, "Value")) is { } value)
            {
                readings.Add(new SensorReading(String(node, "Text") ?? "", value));
            }

            if (node.TryGetProperty("Children", out var children) && children.ValueKind == JsonValueKind.Array)
            {
                // Pushed in reverse so they come off the stack in document order.
                for (var i = children.GetArrayLength() - 1; i >= 0; i--)
                {
                    pending.Push(children[i]);
                }
            }
        }

        return readings;
    }

    /// <summary>
    /// The number at the start of a display value: "24,0 °C" → 24, "61.5 °C" → 61.5, "1200 RPM" → 1200.
    /// The last comma or dot is the decimal separator. Null for empty text and text without a number.
    /// </summary>
    public static double? ParseValue(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        var s = text.Trim();
        var length = 0;
        while (length < s.Length && (char.IsAsciiDigit(s[length]) || s[length] is '-' or '+' or ',' or '.'))
        {
            length++;
        }

        var number = s[..length];
        var separator = number.LastIndexOfAny([',', '.']);
        if (separator >= 0)
        {
            var whole = number[..separator].Replace(",", "", StringComparison.Ordinal).Replace(".", "", StringComparison.Ordinal);
            number = $"{whole}.{number[(separator + 1)..]}";
        }

        return double.TryParse(number, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && double.IsFinite(value)
            ? value
            : null;
    }

    /// <summary>"/intelcpu/0/temperature/16" → "/intelcpu/0"; null for other sensors and other hardware.</summary>
    private static string? CpuOfTemperatureSensor(string sensorId)
    {
        var at = sensorId.LastIndexOf(TemperatureSegment, StringComparison.Ordinal);
        if (at <= 0)
        {
            return null;
        }

        var hardware = sensorId[..at];
        var kind = hardware.Split('/', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return kind is not null && kind.EndsWith("cpu", StringComparison.OrdinalIgnoreCase) ? hardware : null;
    }

    private static string? String(JsonElement node, string property) =>
        node.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
