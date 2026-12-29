namespace DeskDash.Core.Apps;

/// <summary>What an app the user added is.</summary>
public enum AppKind
{
    /// <summary>An app of the Start menu: "shell:AppsFolder\" and the id Windows has for it.</summary>
    StartMenu,

    /// <summary>Any file or folder, by its full path: opened as a double click opens it.</summary>
    File,

    /// <summary>A web page, http or https.</summary>
    Web,
}

/// <summary>
/// The forms a target may have. A path may be of anything, a script too (user's decision 2026-12-29): only the panel, on
/// this computer, adds to the list, and a device sends no more than an id. Not a command or a name the shell would look up
/// somewhere, nor another of its addresses (shell:, ms-settings:), so the panel shows what exactly is opened.
/// </summary>
public static class AppTarget
{
    public const string StartMenuPrefix = @"shell:AppsFolder\";

    public const int MaxLength = 2000;

    private static readonly string[] Programs = [".exe", ".com", ".bat", ".cmd"];

    private static readonly string[] Shortcuts = [".lnk", ".url", ".appref-ms"];

    /// <summary>Null for what may not be started.</summary>
    public static AppKind? KindOf(string? target)
    {
        if (string.IsNullOrWhiteSpace(target) || target.Length > MaxLength || target.Any(char.IsControl) || target.Contains('"'))
        {
            return null;
        }

        if (target.StartsWith(StartMenuPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return target.Length > StartMenuPrefix.Length ? AppKind.StartMenu : null;
        }

        if (target.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || target.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            return Uri.TryCreate(target, UriKind.Absolute, out _) ? AppKind.Web : null;
        }

        return Path.IsPathFullyQualified(target) ? AppKind.File : null;
    }

    /// <summary>Only a program or a batch file itself takes arguments: a shortcut has its own.</summary>
    public static bool TakesArguments(string target) => HasExtension(target, Programs);

    /// <summary>A shortcut says itself which folder its program starts in.</summary>
    public static bool IsShortcut(string target) => HasExtension(target, Shortcuts);

    private static bool HasExtension(string target, string[] extensions) =>
        KindOf(target) == AppKind.File && extensions.Contains(Path.GetExtension(target), StringComparer.OrdinalIgnoreCase);
}
