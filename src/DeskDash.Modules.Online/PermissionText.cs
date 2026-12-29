using System.Text.Json;

namespace DeskDash.Modules.Online;

/// <summary>What a tool of an AI program was given, for the user to read before it is allowed.</summary>
internal static class PermissionText
{
    /// <summary>Every field by its name, whatever it is: the user sees all that is allowed.</summary>
    /// <param name="shown">The fields said elsewhere, or that change nothing.</param>
    public static string Fields(JsonElement input, params string[] shown) =>
        input.ValueKind != JsonValueKind.Object ? "" : string.Join('\n', input.EnumerateObject().Where(p => !shown.Contains(p.Name)).Select(p => p.Value.ValueKind switch
        {
            JsonValueKind.String when p.Value.GetString()!.Contains('\n') => $"{p.Name}:\n{p.Value.GetString()}",
            JsonValueKind.String => $"{p.Name}: {p.Value.GetString()}",
            _ => $"{p.Name}: {p.Value.GetRawText()}",
        }));

    public static string Lines(params string?[] parts) => string.Join('\n', parts.Where(p => !string.IsNullOrWhiteSpace(p)));
}
