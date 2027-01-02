using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Devices;

/// <summary>
/// The paired devices, kept in devices.json: { "devices": [ { "id", "name", "tokenHash", "dashboardId", "pairedAt" } ] }.
/// Read once, at first use; every change is written at once, to a temporary file that then replaces devices.json.
/// A file that can't be read leaves no device paired and is never overwritten, because it holds every device's
/// access: <see cref="FileError"/> says why, and changes throw until the file is fixed and the server restarted.
/// </summary>
public sealed class DeviceRegistry
{
    public const int MaxNameLength = 64;

    private const int TokenBytes = 32;
    private const int IdBytes = 6;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly Lock _gate = new();
    private List<PairedDevice>? _devices;
    private string? _fileError;

    public DeviceRegistry(string path, TimeProvider time, ILogger<DeviceRegistry> logger)
    {
        Path = System.IO.Path.GetFullPath(path);
        _time = time;
        _logger = logger;
    }

    public string Path { get; }

    /// <summary>Why devices.json can't be used, or null when it can (or does not exist yet).</summary>
    public string? FileError
    {
        get
        {
            lock (_gate)
            {
                Load();
                return _fileError;
            }
        }
    }

    /// <summary>Oldest pairing first.</summary>
    public IReadOnlyList<PairedDevice> All()
    {
        lock (_gate)
        {
            return [.. Load()];
        }
    }

    public PairedDevice? Find(string id)
    {
        lock (_gate)
        {
            return Load().FirstOrDefault(d => d.Id == id);
        }
    }

    /// <summary>The device holding <paramref name="token"/>, or null for a missing, wrong or revoked token.</summary>
    public PairedDevice? FindByToken(string? token)
    {
        if (string.IsNullOrEmpty(token))
        {
            return null;
        }

        // Comparing hashes, not tokens: how long a comparison takes says nothing about the token.
        var hash = HashOf(token);
        lock (_gate)
        {
            return Load().FirstOrDefault(d => d.TokenHash == hash);
        }
    }

    /// <summary>Pairs a new device: a new id and token; only the token's hash is saved.</summary>
    /// <param name="kind">App (default) or browser session (its token is kept in an HttpOnly cookie).</param>
    /// <exception cref="InvalidDataException">devices.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">devices.json can't be written.</exception>
    public NewDevice Add(string name, DeviceKind kind = DeviceKind.App)
    {
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenBytes));
        lock (_gate)
        {
            var devices = Writable();
            string id;
            do
            {
                id = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(IdBytes));
            }
            while (devices.Any(d => d.Id == id));

            var device = new PairedDevice(id, CleanName(name), HashOf(token), null, _time.GetUtcNow()) { Kind = kind };
            Save([.. devices, device]);
            _logger.LogInformation("Paired {Name} ({Id})", device.Name, device.Id);
            return new NewDevice(device, token);
        }
    }

    /// <summary>Renames the device and sets its dashboard (null: none). Null when there is no such device.</summary>
    /// <param name="strongActions">Whether it may run strong actions; null leaves it as it is.</param>
    /// <param name="answersAgents">Whether it may answer AI programs; null leaves it as it is.</param>
    /// <param name="approvesAgents">Whether it may allow what AI programs want to do; null leaves it as it is.</param>
    /// <param name="controlsMouse">Whether it may move the pointer and click; null leaves it as it is.</param>
    /// <exception cref="InvalidDataException">devices.json can't be read.</exception>
    /// <exception cref="IOException">devices.json can't be written.</exception>
    public PairedDevice? Update(
        string id, string name, string? dashboardId, bool? strongActions = null, bool? answersAgents = null, bool? approvesAgents = null, bool? controlsMouse = null)
    {
        lock (_gate)
        {
            var devices = Writable();
            var index = devices.FindIndex(d => d.Id == id);
            if (index < 0)
            {
                return null;
            }

            var device = devices[index];
            var updated = device with
            {
                Name = CleanName(name),
                DashboardId = string.IsNullOrWhiteSpace(dashboardId) ? null : dashboardId,
                StrongActionsChoice = strongActions ?? device.StrongActionsChoice,
                AnswersAgents = answersAgents ?? device.AnswersAgents,
                ApprovesAgents = approvesAgents ?? device.ApprovesAgents,
                ControlsMouse = controlsMouse ?? device.ControlsMouse,
            };
            var changed = devices.ToList();
            changed[index] = updated;
            Save(changed);
            return updated;
        }
    }

    /// <summary>Unpairs the device: its token stops working. False when there is no such device.</summary>
    /// <exception cref="InvalidDataException">devices.json can't be read.</exception>
    /// <exception cref="IOException">devices.json can't be written.</exception>
    public bool Remove(string id)
    {
        lock (_gate)
        {
            var devices = Writable();
            var device = devices.FirstOrDefault(d => d.Id == id);
            if (device is null)
            {
                return false;
            }

            Save(devices.Where(d => d.Id != id).ToList());
            _logger.LogInformation("Unpaired {Name} ({Id})", device.Name, device.Id);
            return true;
        }
    }

    /// <summary>Trimmed, at most <see cref="MaxNameLength"/> characters, "Device" when empty.</summary>
    public static string CleanName(string? name)
    {
        var clean = (name ?? "").Trim();
        if (clean.Length > MaxNameLength)
        {
            clean = clean[..MaxNameLength].TrimEnd();
        }

        return clean.Length == 0 ? "Device" : clean;
    }

    public static string HashOf(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private List<PairedDevice> Writable()
    {
        var devices = Load();
        if (_fileError is not null)
        {
            throw new InvalidDataException($"{_fileError} Fix or delete the file, then restart the server.");
        }

        return devices;
    }

    private List<PairedDevice> Load()
    {
        if (_devices is not null)
        {
            return _devices;
        }

        _devices = [];
        if (!File.Exists(Path))
        {
            return _devices;
        }

        try
        {
            var text = File.ReadAllText(Path);
            if (string.IsNullOrWhiteSpace(text))
            {
                return _devices;
            }

            var file = JsonSerializer.Deserialize<DevicesFile>(text, JsonOptions)
                ?? throw new JsonException("The file holds null.");
            var problems = Problems(file.Devices ?? []);
            if (problems is not null)
            {
                throw new JsonException(problems);
            }

            _devices = [.. file.Devices ?? []];
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            _fileError = $"{Path} can't be read, so no device is paired: {ex.Message}";
            _logger.LogError("{Error}", _fileError);
        }

        return _devices;
    }

    private static string? Problems(IReadOnlyList<PairedDevice> devices)
    {
        foreach (var device in devices)
        {
            if (device is null || string.IsNullOrEmpty(device.Id) || string.IsNullOrEmpty(device.TokenHash))
            {
                return "Every device needs an id and a tokenHash.";
            }
        }

        var duplicate = devices.GroupBy(d => d.Id).FirstOrDefault(g => g.Count() > 1);
        return duplicate is null ? null : $"The id '{duplicate.Key}' is used by more than one device.";
    }

    private void Save(List<PairedDevice> devices)
    {
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        var temp = Path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
        {
            JsonSerializer.Serialize(stream, new DevicesFile(devices), JsonOptions);
            stream.Flush(flushToDisk: true);
        }

        Runtime.FileReplace.Move(temp, Path);
        _devices = devices;
    }

    private sealed record DevicesFile(IReadOnlyList<PairedDevice>? Devices);
}
