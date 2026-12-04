using System.Text.Json;
using System.Text.Json.Nodes;

namespace DeskDash.Core.Settings;

/// <summary>
/// The user's settings.json: read it, change it, write it back. A write goes to a temporary file first, which then
/// replaces settings.json, so a crash or a power cut in the middle leaves the old file or the new one, never half of one.
/// Fields it does not know are kept. A file that is not valid JSON is never overwritten: the user may be editing it.
/// Comments in the file are allowed but do not survive a write.
/// </summary>
public sealed class SettingsStore
{
    private static readonly JsonDocumentOptions ReadOptions = new()
    {
        CommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly Lock _gate = new();

    public SettingsStore(string path)
    {
        Path = System.IO.Path.GetFullPath(path);
    }

    public string Path { get; }

    /// <summary>The settings as they are in the file; an empty object when there is no file yet.</summary>
    /// <exception cref="InvalidDataException">The file is not a JSON object.</exception>
    public JsonObject Read()
    {
        lock (_gate)
        {
            return ReadFile();
        }
    }

    /// <summary>
    /// Reads the file, lets <paramref name="change"/> edit the settings and writes them back. Changes run one at a time,
    /// so two of them never overwrite each other. Returns the settings as written.
    /// </summary>
    /// <exception cref="InvalidDataException">The file is not a JSON object; it is left as it is.</exception>
    public JsonObject Update(Action<JsonObject> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        lock (_gate)
        {
            var settings = ReadFile();
            change(settings);
            WriteFile(settings);
            return settings;
        }
    }

    /// <summary>
    /// Replaces the whole file with <paramref name="settings"/>, without reading it first: also fixes a file that is
    /// not valid JSON. Used when the admin panel saves every setting at once.
    /// </summary>
    public void Write(JsonObject settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        lock (_gate)
        {
            WriteFile(settings);
        }
    }

    private JsonObject ReadFile()
    {
        if (!File.Exists(Path))
        {
            return [];
        }

        var text = File.ReadAllText(Path);
        if (string.IsNullOrWhiteSpace(text))
        {
            return [];
        }

        JsonNode? node;
        try
        {
            node = JsonNode.Parse(text, documentOptions: ReadOptions);
        }
        catch (JsonException ex)
        {
            throw new InvalidDataException($"{Path} is not valid JSON: {ex.Message}", ex);
        }

        return node as JsonObject ?? throw new InvalidDataException($"{Path} must hold a JSON object {{ ... }}.");
    }

    private void WriteFile(JsonObject settings)
    {
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        var temp = Path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
        {
            using (var writer = new Utf8JsonWriter(stream, new JsonWriterOptions { Indented = true }))
            {
                settings.WriteTo(writer);
            }

            stream.Flush(flushToDisk: true);
        }

        File.Move(temp, Path, overwrite: true);
    }
}
