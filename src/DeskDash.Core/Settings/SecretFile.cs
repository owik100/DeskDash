using System.Text.Json;
using DeskDash.Core.Platform;
using DeskDash.Core.Runtime;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Settings;

/// <summary>One secret of the user for a service, encrypted in a file of its own: { "secret" }. Read once, at first use.</summary>
/// <param name="what">What it is, for the log: "YouTube key".</param>
public abstract class SecretFile(string path, string what, ISecretProtector protector, ILogger logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly Lock _gate = new();
    private bool _loaded;
    private string? _secret;

    /// <summary>Null when there is none, or when the saved one can't be decrypted here.</summary>
    public string? Current
    {
        get
        {
            lock (_gate)
            {
                if (!_loaded)
                {
                    _secret = Load();
                    _loaded = true;
                }

                return _secret;
            }
        }
    }

    /// <param name="secret">Null removes the one there is.</param>
    /// <exception cref="IOException">The file can't be written; the old one stays in use.</exception>
    public void Save(string? secret)
    {
        lock (_gate)
        {
            if (secret is null)
            {
                // Without the folder there is no file either, which Delete would not take.
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
            else
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                var temp = path + ".tmp";
                File.WriteAllText(temp, JsonSerializer.Serialize(new Entry(protector.Protect(secret)), JsonOptions));
                FileReplace.Move(temp, path);
            }

            _secret = secret;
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
            logger.LogWarning("{Path} can't be read, so there is no {What}: {Error}", path, what, ex.Message);
        }

        return null;
    }

    private sealed record Entry(string? Secret);
}
