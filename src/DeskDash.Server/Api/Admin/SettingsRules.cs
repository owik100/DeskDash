using System.Text.Json;
using System.Text.Json.Nodes;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Checks the settings the server knows before settings.json is written, so a typo in the panel can't stop the
/// server from starting. Names are compared ignoring case, as the server reads them. Other fields are allowed and kept.
/// </summary>
public static class SettingsRules
{
    public static IReadOnlyList<string> Validate(JsonObject settings)
    {
        var errors = new List<string>();

        if (Section(settings, "Server", errors) is { } server)
        {
            if (Get(server, "Port") is { } port && !(IsWholeNumber(port, out var p) && p is >= 1 and <= 65535))
            {
                errors.Add("Server.Port must be a whole number between 1 and 65535.");
            }

            if (Get(server, "AllowLan") is { } lan && lan.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
            {
                errors.Add("Server.AllowLan must be true or false.");
            }
        }

        if (Section(settings, "LibreHardwareMonitor", errors) is { } lhm && Get(lhm, "DataUrl") is { } url)
        {
            var text = url.GetValueKind() == JsonValueKind.String ? url.GetValue<string>() : null;
            if (text is null || (text.Length > 0 && !(Uri.TryCreate(text, UriKind.Absolute, out var uri) &&
                    (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))))
            {
                errors.Add("LibreHardwareMonitor.DataUrl must be an http(s) address, or empty to turn it off.");
            }
        }

        if (Section(settings, "Demand", errors) is { } demand && Get(demand, "HttpLeaseSeconds") is { } lease &&
            !(IsNumber(lease, out var seconds) && seconds > 0))
        {
            errors.Add("Demand.HttpLeaseSeconds must be a number above 0.");
        }

        if (Section(settings, "Thresholds", errors) is { } thresholds)
        {
            foreach (var (key, value) in thresholds)
            {
                if (value is not JsonObject threshold)
                {
                    errors.Add($"Thresholds.{key} must be an object {{ \"Warning\": 80, \"Critical\": 95 }}.");
                    continue;
                }

                double? warning = null, critical = null;
                foreach (var name in new[] { "Warning", "Critical" })
                {
                    if (Get(threshold, name) is not { } limit)
                    {
                        continue;
                    }

                    if (!IsNumber(limit, out var number))
                    {
                        errors.Add($"Thresholds.{key}.{name} must be a number.");
                    }
                    else if (name == "Warning")
                    {
                        warning = number;
                    }
                    else
                    {
                        critical = number;
                    }
                }

                if (warning > critical)
                {
                    errors.Add($"Thresholds.{key}: Warning ({warning}) must not be above Critical ({critical}).");
                }
            }
        }

        return errors;
    }

    private static JsonObject? Section(JsonObject settings, string name, List<string> errors)
    {
        var node = Get(settings, name);
        if (node is null || node is JsonObject)
        {
            return node as JsonObject;
        }

        errors.Add($"{name} must be an object {{ ... }}.");
        return null;
    }

    private static JsonNode? Get(JsonObject obj, string name) =>
        obj.FirstOrDefault(p => string.Equals(p.Key, name, StringComparison.OrdinalIgnoreCase)).Value;

    private static bool IsNumber(JsonNode node, out double value)
    {
        value = 0;
        return node.GetValueKind() == JsonValueKind.Number && node.AsValue().TryGetValue(out value);
    }

    private static bool IsWholeNumber(JsonNode node, out int value)
    {
        value = 0;
        return node.GetValueKind() == JsonValueKind.Number && node.AsValue().TryGetValue(out value);
    }
}
