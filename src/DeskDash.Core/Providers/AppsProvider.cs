using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using DeskDash.Core.Apps;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Runtime;

namespace DeskDash.Core.Providers;

/// <summary>
/// The icons of the apps the user added, each read once: the user's own picture when there is one (a PNG in the folder,
/// named by the app's id), else the one Windows has. As with covers (<see cref="MediaArtCache"/>), the id
/// is the only key to the picture: a keyed hash that only clients given apps.list learn, so what is installed here can't
/// be asked for by guessing.
/// </summary>
public sealed class AppIcons(IAppLauncher launcher, string folder)
{
    /// <summary>The panel sends 192 × 192.</summary>
    public const int MaxSide = 512;

    public const int MaxBytes = 512 * 1024;

    private static ReadOnlySpan<byte> PngStart => [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, (byte)'I', (byte)'H', (byte)'D', (byte)'R'];

    private readonly byte[] _secret = RandomNumberGenerator.GetBytes(32);
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (string Target, string Hash, AppIcon Icon)> _icons = new(StringComparer.Ordinal);

    /// <summary>Grows with every own icon set or cleared: one read meanwhile is not kept.</summary>
    private int _changes;

    /// <summary>The id of the app's icon for /api/apps/icon/{id}; null when it has none.</summary>
    public string? IdOf(SavedApp app)
    {
        int changes;
        lock (_gate)
        {
            changes = _changes;
            if (_icons.TryGetValue(app.Id, out var known) && known.Target == app.Target)
            {
                return known.Hash;
            }
        }

        // Outside the lock: it takes a while.
        if ((ReadOwn(app.Id) ?? (app.Kind == AppKind.Web ? null : launcher.GetIcon(app.Target))) is not { } icon)
        {
            return null; // looked for again next time: the app may be in the middle of an update
        }

        var hash = Convert.ToHexStringLower(HMACSHA256.HashData(_secret, icon.Bytes))[..32];
        lock (_gate)
        {
            if (changes == _changes)
            {
                _icons[app.Id] = (app.Target, hash, icon);
            }
        }

        return hash;
    }

    /// <summary>Whether the user gave the app a picture of their own.</summary>
    public bool HasOwn(string appId) => OwnFile(appId) is { } file && File.Exists(file);

    /// <summary>Whether it is a PNG of a size an icon may have.</summary>
    public static bool IsIcon(ReadOnlySpan<byte> bytes) =>
        bytes.Length is > 24 and <= MaxBytes && bytes.StartsWith(PngStart)
        && BinaryPrimitives.ReadUInt32BigEndian(bytes[16..]) is > 0 and <= MaxSide
        && BinaryPrimitives.ReadUInt32BigEndian(bytes[20..]) is > 0 and <= MaxSide;

    /// <summary>Gives the app this picture in place of its own icon.</summary>
    /// <exception cref="ArgumentException">It is no icon (<see cref="IsIcon"/>), or the app's id can't name a file.</exception>
    /// <exception cref="IOException">It can't be written.</exception>
    public void SetOwn(string appId, byte[] png)
    {
        if (!IsIcon(png) || OwnFile(appId) is not { } file)
        {
            throw new ArgumentException("Not a PNG of an icon's size.", nameof(png));
        }

        Directory.CreateDirectory(folder);
        var temporary = file + ".tmp";
        File.WriteAllBytes(temporary, png);
        FileReplace.Move(temporary, file);
        Forget(appId);
    }

    /// <summary>Back to the icon Windows has.</summary>
    /// <exception cref="IOException">The picture can't be deleted.</exception>
    public void ClearOwn(string appId)
    {
        if (HasOwn(appId))
        {
            File.Delete(OwnFile(appId)!);
        }

        Forget(appId);
    }

    private void Forget(string appId)
    {
        lock (_gate)
        {
            _changes++;
            _icons.Remove(appId);
        }
    }

    private AppIcon? ReadOwn(string appId)
    {
        try
        {
            return HasOwn(appId) && File.ReadAllBytes(OwnFile(appId)!) is var bytes && IsIcon(bytes) ? new AppIcon(bytes, "image/png") : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>Null for an id no app of ours has: apps.json can be written by hand, and the id names a file.</summary>
    private string? OwnFile(string appId) => appId.Length is > 0 and <= 64 && appId.All(char.IsAsciiLetterOrDigit) ? Path.Combine(folder, appId + ".png") : null;

    /// <summary>Null when no app has this icon.</summary>
    public AppIcon? Get(string id)
    {
        lock (_gate)
        {
            return _icons.Values.FirstOrDefault(i => i.Hash == id).Icon;
        }
    }

    /// <summary>Forgets the icons of apps that are not in the list any more.</summary>
    public void Keep(IReadOnlyList<SavedApp> apps)
    {
        lock (_gate)
        {
            foreach (var gone in _icons.Keys.Except(apps.Select(a => a.Id)).ToList())
            {
                _icons.Remove(gone);
            }
        }
    }
}

/// <summary>
/// apps.list: the apps a device may open and which of them run, looked at every 2 s while a widget shows them. Not in the
/// catalog: a widget is made of the apps chosen in the editor.
/// </summary>
public sealed class AppsProvider(AppList apps, IAppLauncher launcher, AppIcons icons) : IDataProvider
{
    public const string Key = "apps.list";

    public string Name => "apps";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            Key,
            DataValueType.List,
            "The apps and web pages that can be opened on the PC with apps.open: [{ id, name, kind, icon, running }]; kind is app or web, "
                + "icon the id for /api/apps/icon/{id} (null without one), running whether the app runs now",
            Cost: DataCost.OnDemand,
            Listed: false),
    ];

    public TimeSpan Interval => TimeSpan.FromSeconds(2);

    public void Collect(IDataStore store)
    {
        var all = apps.All();
        icons.Keep(all);
        var running = launcher.Running([.. all.Where(HasRunning).Select(a => a.Target).Distinct(StringComparer.Ordinal)]);
        store.Publish(new Dictionary<string, JsonNode?>
        {
            [Key] = new JsonArray([.. all.Select(app => new JsonObject
            {
                ["id"] = app.Id,
                ["name"] = app.Name,
                ["kind"] = app.Kind == AppKind.Web ? "web" : "app",
                ["icon"] = icons.IdOf(app),
                ["running"] = HasRunning(app) && running.Contains(app.Target),
            })]),
        });
    }

    /// <summary>
    /// Not a web page, and not a program with arguments: that it runs does not say it was started with these (one browser
    /// for several profiles).
    /// </summary>
    public static bool HasRunning(SavedApp app) => app.Kind != AppKind.Web && app.Arguments is null;
}
