namespace DeskDash.Core.Apps;

/// <summary>What an app the user added is.</summary>
public enum AppKind
{
    /// <summary>An app of the Start menu: "shell:AppsFolder\" and the id Windows has for it.</summary>
    StartMenu,

    /// <summary>A program (.exe) or a shortcut to one, by its full path.</summary>
    File,

    /// <summary>A web page, http or https.</summary>
    Web,
}

/// <summary>
/// What may be started: only these forms of a target, so that nothing else the shell would open (a script, a command, a
/// document) gets to it, whoever wrote it into apps.json.
/// </summary>
public static class AppTarget
{
    public const string StartMenuPrefix = @"shell:AppsFolder\";

    public const int MaxLength = 2000;

    /// <summary>Programs, shortcuts to them (Steam's for a game are .url) and apps installed from a web page.</summary>
    private static readonly string[] Extensions = [".exe", ".lnk", ".url", ".appref-ms"];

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

        return Path.IsPathFullyQualified(target) && Extensions.Contains(Path.GetExtension(target), StringComparer.OrdinalIgnoreCase) ? AppKind.File : null;
    }

    /// <summary>Only a program itself takes arguments: a shortcut has its own.</summary>
    public static bool TakesArguments(string target) =>
        KindOf(target) == AppKind.File && Path.GetExtension(target).Equals(".exe", StringComparison.OrdinalIgnoreCase);
}
