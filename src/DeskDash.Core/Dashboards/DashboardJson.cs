using System.Text.Json;
using System.Text.Json.Serialization;

namespace DeskDash.Core.Dashboards;

/// <summary>Reads dashboard JSON (Dashboards/*.json) into a checked <see cref="Dashboard"/>.</summary>
public static class DashboardJson
{
    /// <summary>
    /// camelCase like the API. The files are edited by hand too, so comments and trailing commas are allowed, and a
    /// misspelled property ("colums") is an error instead of being silently ignored.
    /// </summary>
    public static JsonSerializerOptions Options { get; } = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        RespectNullableAnnotations = true,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        WriteIndented = true,
    };

    private static ReadOnlySpan<byte> Utf8Bom => [0xEF, 0xBB, 0xBF];

    /// <summary>
    /// The dashboard when the JSON is valid and passes <see cref="DashboardRules"/>; otherwise every problem found.
    /// A UTF-8 byte order mark at the start is skipped: Notepad's "UTF-8 with BOM" and Windows PowerShell 5.1 write one,
    /// and the JSON reader would stop at it.
    /// </summary>
    public static DashboardReadResult Read(ReadOnlySpan<byte> utf8Json)
    {
        if (utf8Json.StartsWith(Utf8Bom))
        {
            utf8Json = utf8Json[Utf8Bom.Length..];
        }

        Dashboard? dashboard;
        try
        {
            dashboard = JsonSerializer.Deserialize<Dashboard>(utf8Json, Options);
        }
        catch (JsonException ex)
        {
            // Most messages say where the problem is; the one for a missing required property does not.
            var where = ex.Path is not null && !ex.Message.Contains("Path:", StringComparison.Ordinal)
                ? $" Path: {ex.Path} | LineNumber: {ex.LineNumber}"
                : "";
            return new DashboardReadResult(null, [ex.Message + where]);
        }

        if (dashboard is null)
        {
            return new DashboardReadResult(null, ["The file holds null instead of a dashboard."]);
        }

        dashboard = DashboardProfiles.WithGrid(dashboard);
        var errors = DashboardRules.Validate(dashboard);
        return new DashboardReadResult(errors.Count == 0 ? dashboard : null, errors);
    }
}

/// <param name="Dashboard">Null when <paramref name="Errors"/> is not empty.</param>
public sealed record DashboardReadResult(Dashboard? Dashboard, IReadOnlyList<string> Errors);
