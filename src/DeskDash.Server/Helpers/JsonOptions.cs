using System.Text.Json;
using System.Text.Json.Serialization;

namespace DeskDash.Server.Helpers;

/// <summary>
/// Shared JSON serialization options for the application.
/// </summary>
public static class JsonOptions
{
    /// <summary>
    /// Options for reading dashboard JSON files (PascalCase in files).
    /// </summary>
    public static JsonSerializerOptions Dashboard { get; } = new()
    {
        PropertyNameCaseInsensitive = true,
        WriteIndented = true,
        Converters =
        {
            new JsonStringEnumConverter()
        }
    };
}
