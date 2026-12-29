using System.Text.Json;
using DeskDash.Core.Platform;
using DeskDash.Core.Runtime;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Obs;

/// <summary>How to reach OBS on this computer: the port of its WebSocket server and its password.</summary>
/// <param name="Password">Null when none was entered, or when the saved one can't be decrypted here.</param>
public sealed record ObsAccess(int Port, string? Password)
{
    /// <summary>The port OBS uses unless changed there.</summary>
    public const int DefaultPort = 4455;

    // The password never gets in a log by accident.
    public override string ToString() => $"port {Port}";
}

/// <summary>
/// The port and password of OBS, kept in obs.json: { "port", "secret" }, the password encrypted. It goes to nobody, not
/// even back to the panel. A file that can't be read counts as none: saving in the panel writes it anew.
/// </summary>
public sealed class ObsAccessStore(string path, ISecretProtector protector, ILogger<ObsAccessStore> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly Lock _gate = new();
    private ObsAccess? _current;

    /// <summary>What was saved last. The same instance until the next <see cref="Save"/>, which always gives a new one.</summary>
    public ObsAccess Current
    {
        get
        {
            lock (_gate)
            {
                return _current ??= Load();
            }
        }
    }

    /// <param name="password">Null keeps the one there is, empty removes it.</param>
    /// <exception cref="IOException">obs.json can't be written; the old values stay in use.</exception>
    public ObsAccess Save(int port, string? password)
    {
        lock (_gate)
        {
            var kept = password ?? (_current ??= Load()).Password;
            var next = new ObsAccess(port, string.IsNullOrEmpty(kept) ? null : kept);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temp = path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(new Entry(port, next.Password is { } secret ? protector.Protect(secret) : null), JsonOptions));
            FileReplace.Move(temp, path);
            return _current = next;
        }
    }

    private ObsAccess Load()
    {
        try
        {
            if (File.Exists(path) && JsonSerializer.Deserialize<Entry>(File.ReadAllText(path), JsonOptions) is { } entry)
            {
                return new ObsAccess(
                    entry.Port is > 0 and <= ushort.MaxValue ? entry.Port : ObsAccess.DefaultPort,
                    entry.Secret is { Length: > 0 } secret ? protector.Unprotect(secret) : null);
            }
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            logger.LogWarning("{Path} can't be read, so OBS is asked without a password: {Error}", path, ex.Message);
        }

        return new ObsAccess(ObsAccess.DefaultPort, null);
    }

    private sealed record Entry(int Port, string? Secret);
}
