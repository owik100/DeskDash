using System.Text.Json.Nodes;
using DeskDash.Server.Hosting;
using static DeskDash.Server.Api.Admin.SettingsRules;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Puts a checked PUT /api/admin/settings body (<see cref="SettingsRules"/>) into the contents of settings.json.
/// Only the sections and fields in the body change; everything else in the file stays, with the user's own spelling of
/// names. "Thresholds" is replaced as a whole: the body lists every key that has one.
/// </summary>
public static class SettingsMerge
{
    /// <param name="file">The contents of settings.json, changed in place.</param>
    /// <param name="change">The checked body.</param>
    /// <param name="thresholdsOutsideTheFile">
    /// Threshold keys set by other layers (appsettings.json): one the body leaves out is written as "off", which removes it.
    /// </param>
    public static void Apply(JsonObject file, JsonObject change, IReadOnlyCollection<string> thresholdsOutsideTheFile)
    {
        foreach (var (name, node) in change)
        {
            var values = (JsonObject)node!;
            if (string.Equals(name, Thresholds, StringComparison.OrdinalIgnoreCase))
            {
                var thresholds = new JsonObject();
                foreach (var (key, threshold) in values)
                {
                    var limits = (JsonObject)threshold!;
                    var written = new JsonObject();
                    foreach (var field in ThresholdFields)
                    {
                        // Null or left out: not set (the theme's color, blinking).
                        if (Get(limits, field) is { } value)
                        {
                            written[field] = value.DeepClone();
                        }
                    }

                    thresholds[key] = written;
                }

                foreach (var key in thresholdsOutsideTheFile)
                {
                    if (!Has(thresholds, key))
                    {
                        thresholds[key] = DeskSettings.ThresholdOff;
                    }
                }

                Set(file, Thresholds, thresholds);
                continue;
            }

            var canonical = SectionName(name);
            if (Section(file, canonical) is not { } section)
            {
                section = new JsonObject();
                Set(file, canonical, section);
            }

            foreach (var (field, value) in values)
            {
                Set(section, FieldName(field), value?.DeepClone());
            }
        }
    }

    /// <summary>Sets a field, keeping the name as the file spells it when it is already there in another case.</summary>
    private static void Set(JsonObject obj, string name, JsonNode? value)
    {
        var existing = obj.Select(p => p.Key).FirstOrDefault(k => string.Equals(k, name, StringComparison.OrdinalIgnoreCase));
        obj[existing ?? name] = value;
    }

    private static string SectionName(string name) =>
        new[] { SettingsRules.Server, SettingsRules.LibreHardwareMonitor, SettingsRules.Demand }.First(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase));

    private static string FieldName(string name) =>
        new[] { Port, DataUrl, HttpLeaseSeconds }.First(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase));
}
