using System.Runtime.InteropServices;
using DeskDash.Core.Apps;
using DeskDash.Core.Platform;
using static DeskDash.Platform.Windows.Apps.ShellInterop;

namespace DeskDash.Platform.Windows.Apps;

/// <summary>What an app is behind its target: how its processes and windows are told from others.</summary>
/// <param name="Path">The full path of its program; null when it is not known, or the program is started with arguments and
/// so may be another app's too (a command prompt for a tool, a web app of a browser).</param>
/// <param name="AppId">The id Windows has for the app (AUMID); null for a program by its path.</param>
public sealed record AppIdentity(string? Path, string? AppId);

/// <summary>
/// Items of the Windows shell: the apps of the Start menu, programs and shortcuts. Call on an STA thread
/// (<see cref="StaThread"/>), as the shell expects.
/// </summary>
internal static class ShellItems
{
    /// <summary>Links to pages and documents that programs put in the Start menu; not apps. A game's "steam://" is one.</summary>
    private static readonly string[] NotApps = ["http://", "https://", "file://"];

    /// <summary>The apps of the Start menu, as "All apps" lists them, desktop and store apps alike.</summary>
    public static IReadOnlyList<InstalledApp> StartMenu()
    {
        var folder = (IShellItem2)SHGetKnownFolderItem(AppsFolder, 0, 0, typeof(IShellItem2).GUID);
        var items = (IEnumShellItems)folder.BindToHandler(0, EnumItems, typeof(IEnumShellItems).GUID);
        var apps = new List<InstalledApp>();
        while (items.Next(1, out var item, out var fetched) == 0 && fetched == 1 && item is not null)
        {
            var id = item.GetDisplayName(ParentRelativeParsing);
            var target = AppTarget.StartMenuPrefix + id;
            if (AppTarget.KindOf(target) is not null && !NotApps.Any(link => id.StartsWith(link, StringComparison.OrdinalIgnoreCase)))
            {
                apps.Add(new InstalledApp(item.GetDisplayName(NormalDisplay), target));
            }
        }

        return [.. apps.OrderBy(a => a.Name, StringComparer.CurrentCultureIgnoreCase)];
    }

    /// <summary>Null when there is no such item.</summary>
    public static AppIdentity? Identify(string target)
    {
        if (Find(target) is not { } item)
        {
            return null;
        }

        var isStartMenu = AppTarget.KindOf(target) == AppKind.StartMenu;
        var path = !isStartMenu && System.IO.Path.GetExtension(target).Equals(".exe", StringComparison.OrdinalIgnoreCase) ? target : Text(item, LinkTarget);
        var isProgram = path is not null && path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && System.IO.Path.IsPathFullyQualified(path);
        return new AppIdentity(
            isProgram && string.IsNullOrWhiteSpace(Text(item, LinkArguments)) ? path : null,
            isStartMenu ? target[AppTarget.StartMenuPrefix.Length..] : Text(item, AppUserModelId));
    }

    /// <summary>The item's icon as a bitmap to be deleted with DeleteObject; 0 when it has none.</summary>
    public static nint Icon(string target, int size)
    {
        const uint iconOnly = 0x4; // SIIGBF_ICONONLY: no preview of what is in the file
        return Find(target) is IShellItemImageFactory images && images.GetImage(new Size(size, size), iconOnly, out var bitmap) == 0 ? bitmap : 0;
    }

    private static IShellItem2? Find(string target)
    {
        try
        {
            return (IShellItem2)SHCreateItemFromParsingName(target, 0, typeof(IShellItem2).GUID);
        }
        catch (Exception ex) when (ex is COMException or IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    private static string? Text(IShellItem2 item, in PropertyKey key) =>
        item.GetString(key, out var text) == 0 && !string.IsNullOrEmpty(text) ? text : null;
}
