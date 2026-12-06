using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using DeskDash.Core.Actions;
using DeskDash.Core.Catalog;
using DeskDash.Core.Data;

namespace DeskDash.Server.Api;

/// <summary>
/// Value of one key on the wire: { "v": 91, "w": { "pc-monitoring/cpu": "warning" }, "stale": true }.
/// "w" lists the widgets ("{dashboardId}/{widgetId}") whose warning or critical level the value reaches; a widget
/// that is not there is normal. "w" and "stale" are left out when not set, to keep messages small for ESP32.
/// </summary>
public sealed record DataValueDto(
    [property: JsonPropertyName("v")] JsonNode? V,
    [property: JsonPropertyName("w"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, string>? W,
    [property: JsonPropertyName("stale"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Stale)
{
    public static DataValueDto From(DataValue value) =>
        new(
            value.Value,
            value.Widgets is { Count: > 0 } widgets ? widgets.ToDictionary(w => w.Key, w => ApiNames.Of(w.Value), StringComparer.Ordinal) : null,
            value.Stale ? true : null);
}

/// <summary>Response of GET /api/data: same shape as the "data" message, plus patterns that matched nothing.</summary>
public sealed record DataResponse(
    long Ts,
    IReadOnlyDictionary<string, DataValueDto> Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Unknown);

/// <summary>A data key in the catalog.</summary>
public sealed record CatalogKeyDto(
    string Key,
    string Type,
    string Description,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Unit,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Precision,
    string Cost,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Reason,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? MaxKey,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Constant,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SetBy,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ChoicesKey,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Steps)
{
    public static CatalogKeyDto From(CatalogKey key) => new(
        key.Info.Key,
        ApiNames.Of(key.Info.Type),
        key.Info.Description,
        key.Info.Unit,
        key.Info.Precision,
        ApiNames.Of(key.Info.Cost),
        ApiNames.Of(key.Status.State),
        key.Status.Reason,
        key.Info.MaxKey,
        key.Info.Constant ? true : null,
        key.Info.SetBy,
        key.Info.ChoicesKey,
        key.Status.Steps);
}

/// <summary>
/// An action in the catalog:
/// { "id": "audio.setVolume", "description": "...", "value": { "type": "number", "min": 0, "max": 100 }, "state": "available" }.
/// "value" is left out when the action takes none, "confirm" when no confirmation is needed.
/// </summary>
public sealed record CatalogActionDto(
    string Id,
    string Description,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ActionValueDto? Value,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Confirm,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Reason,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Steps)
{
    public static CatalogActionDto From(CatalogAction action) => new(
        action.Info.Id,
        action.Info.Description,
        action.Info.Value is { } v ? new ActionValueDto(ApiNames.Of(v.Type), v.Min, v.Max) : null,
        action.Info.Confirm == ActionConfirm.None ? null : ApiNames.Of(action.Info.Confirm),
        ApiNames.Of(action.Status.State),
        action.Status.Reason,
        action.Status.Steps);
}

public sealed record ActionValueDto(
    string Type,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Min,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Max);

/// <summary>Response of GET /api/catalog.</summary>
public sealed record CatalogResponse(string Platform, IReadOnlyList<CatalogKeyDto> Keys, IReadOnlyList<CatalogActionDto> Actions);

/// <summary>
/// Response of POST /api/actions/{id}: { "ok": true } or { "ok": false, "error": "...", "code": "unknownAction" }.
/// Same fields as the "result" message of the other transports.
/// </summary>
public sealed record ActionResultDto(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Error,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Code)
{
    public static ActionResultDto From(ActionOutcome outcome) =>
        new(outcome.Ok, outcome.Error, outcome.Code is { } c ? ApiNames.Of(c) : null);
}

/// <summary>A failed request that is not an action: { "error": "No dashboard with id 'x'." }.</summary>
public sealed record ErrorDto(string Error);

/// <summary>Enum values as they appear in the protocol: camelCase ("needsSetup", "number", "critical").</summary>
public static class ApiNames
{
    public static string Of<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());
}
