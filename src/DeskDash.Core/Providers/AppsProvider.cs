using System.Security.Cryptography;
using System.Text.Json.Nodes;
using DeskDash.Core.Apps;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// The icons of the apps the user added, each read from Windows once. As with covers (<see cref="MediaArtCache"/>), the id
/// is the only key to the picture: a keyed hash that only clients given apps.list learn, so what is installed here can't
/// be asked for by guessing.
/// </summary>
public sealed class AppIcons(IAppLauncher launcher)
{
    private readonly byte[] _secret = RandomNumberGenerator.GetBytes(32);
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (string Target, string Hash, AppIcon Icon)> _icons = new(StringComparer.Ordinal);

    /// <summary>The id of the app's icon for /api/apps/icon/{id}; null when it has none.</summary>
    public string? IdOf(SavedApp app)
    {
        if (app.Kind == AppKind.Web)
        {
            return null;
        }

        lock (_gate)
        {
            if (_icons.TryGetValue(app.Id, out var known) && known.Target == app.Target)
            {
                return known.Hash;
            }
        }

        // Outside the lock: it takes a while.
        if (launcher.GetIcon(app.Target) is not { } icon)
        {
            return null; // looked for again next time: the app may be in the middle of an update
        }

        var hash = Convert.ToHexStringLower(HMACSHA256.HashData(_secret, icon.Bytes))[..32];
        lock (_gate)
        {
            _icons[app.Id] = (app.Target, hash, icon);
        }

        return hash;
    }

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
