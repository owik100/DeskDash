using System.Text.Json;

namespace DeskDash.Modules.Online;

/// <summary>Parts of a program's answer that may be missing or of another type: null then.</summary>
internal static class JsonParts
{
    public static JsonElement? Object(JsonElement parent, string name) => Part(parent, name, JsonValueKind.Object);

    public static string? Text(JsonElement parent, string name) => Part(parent, name, JsonValueKind.String)?.GetString();

    public static double? Number(JsonElement parent, string name) => Part(parent, name, JsonValueKind.Number)?.GetDouble();

    private static JsonElement? Part(JsonElement parent, string name, JsonValueKind kind) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == kind ? value : null;
}
