using System.Text.Json.Nodes;
using static DeskDash.Server.Api.Admin.SettingsRules;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Puts a checked PUT /api/admin/settings body (<see cref="SettingsRules"/>) into the contents of settings.json.
/// Only the sections and fields in the body change; everything else in the file stays, with the user's own spelling of
/// names (also sections the server no longer reads, e.g. an old "Thresholds").
/// </summary>
public static class SettingsMerge
{
    /// <param name="file">The contents of settings.json, changed in place.</param>
    /// <param name="change">The checked body.</param>
    public static void Apply(JsonObject file, JsonObject change)
    {
        foreach (var (name, node) in change)
        {
            var values = (JsonObject)node!;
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
        new[] { SettingsRules.Server, SettingsRules.LibreHardwareMonitor, SettingsRules.Demand, SettingsRules.Usb, SettingsRules.Logs, SettingsRules.Network, SettingsRules.Browser }.First(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase));

    private static string FieldName(string name) =>
        new[] { Port, SecurePort, DataUrl, CpuFan, HttpLeaseSeconds, AutoForward, AdbPath, WriteToFile, Adapter, PingHost, Enabled }.First(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase));
}
