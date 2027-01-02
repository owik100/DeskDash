using System.Text.Json;
using DeskDash.Core.Platform;
using DeskDash.Core.Runtime;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Channels;

/// <summary>
/// The user's own key of the YouTube Data API, kept in youtube.json: { "secret" }, encrypted. YouTube gives no numbers
/// without one, and its rules forbid a key in an open source program, so each user has their own. It goes only to
/// YouTube, not even back to the panel.
/// </summary>
public sealed class YouTubeKeyStore(string path, ISecretProtector protector, ILogger<YouTubeKeyStore> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly Lock _gate = new();
    private bool _loaded;
    private string? _key;

    /// <summary>Null when none was entered, or when the saved one can't be decrypted here.</summary>
    public string? Current
    {
        get
        {
            lock (_gate)
            {
                if (!_loaded)
                {
                    _key = Load();
                    _loaded = true;
                }

                return _key;
            }
        }
    }

    /// <summary>Whether this can be a key at all: it goes in a header of the request.</summary>
    public static bool IsKey(string text) => text.Length is > 0 and <= 200 && text.All(c => c is > ' ' and <= '~');

    /// <param name="key">Null removes the one there is.</param>
    /// <exception cref="IOException">youtube.json can't be written; the old key stays in use.</exception>
    public void Save(string? key)
    {
        lock (_gate)
        {
            if (key is null)
            {
                File.Delete(path);
            }
            else
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                var temp = path + ".tmp";
                File.WriteAllText(temp, JsonSerializer.Serialize(new Entry(protector.Protect(key)), JsonOptions));
                FileReplace.Move(temp, path);
            }

            _key = key;
            _loaded = true;
        }
    }

    private string? Load()
    {
        try
        {
            if (File.Exists(path) && JsonSerializer.Deserialize<Entry>(File.ReadAllText(path), JsonOptions)?.Secret is { Length: > 0 } secret)
            {
                return protector.Unprotect(secret);
            }
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            logger.LogWarning("{Path} can't be read, so there is no YouTube key: {Error}", path, ex.Message);
        }

        return null;
    }

    private sealed record Entry(string? Secret);
}
