using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using DeskDash.Core.Catalog;
using DeskDash.Core.Data;

namespace DeskDash.Server.Api;

/// <summary>
/// Value of one key on the wire: { "v": 34.2, "s": "normal", "stale": true }.
/// "s" and "stale" are left out when not set, to keep messages small for ESP32.
/// </summary>
public sealed record DataValueDto(
    [property: JsonPropertyName("v")] JsonNode? V,
    [property: JsonPropertyName("s"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? S,
    [property: JsonPropertyName("stale"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Stale)
{
    public static DataValueDto From(DataValue value) =>
        new(value.Value, value.Status is { } s ? ApiNames.Of(s) : null, value.Stale ? true : null);
}

/// <summary>Response of GET /api/data: same shape as the "data" message, plus patterns that matched nothing.</summary>
public sealed record DataResponse(
    long Ts,
    IReadOnlyDictionary<string, DataValueDto> Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Unknown);

public sealed record CatalogKeyDto(
    string Key,
    string Type,
    string Description,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Unit,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Precision,
    string Cost,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Reason)
{
    public static CatalogKeyDto From(CatalogKey key) => new(
        key.Info.Key,
        ApiNames.Of(key.Info.Type),
        key.Info.Description,
        key.Info.Unit,
        key.Info.Precision,
        ApiNames.Of(key.Info.Cost),
        ApiNames.Of(key.Status.State),
        key.Status.Reason);
}

/// <summary>Response of GET /api/catalog. Actions join in phase 1a step 4.</summary>
public sealed record CatalogResponse(string Platform, IReadOnlyList<CatalogKeyDto> Keys, IReadOnlyList<object> Actions);

/// <summary>Enum values as they appear in the protocol: camelCase ("needsSetup", "number", "critical").</summary>
public static class ApiNames
{
    public static string Of<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());
}
