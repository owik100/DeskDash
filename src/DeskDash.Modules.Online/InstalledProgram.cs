namespace DeskDash.Modules.Online;

/// <summary>Where a command line program the user installed is.</summary>
public static class InstalledProgram
{
    /// <summary>The whole path of the program, null when it is not on this computer.</summary>
    /// <param name="name">As it is typed: "claude".</param>
    /// <param name="localFolder">Where its own installer puts it on Windows, under %LOCALAPPDATA%.</param>
    public static string? Find(string name, string? localFolder = null) => Locate(
        name,
        Environment.GetEnvironmentVariable("PATH"),
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        localFolder is null ? null : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), localFolder),
        OperatingSystem.IsWindows(),
        File.Exists);

    /// <summary>
    /// From PATH, else where the installers put such programs: a server started before the installation has the old PATH.
    /// </summary>
    public static string? Locate(string name, string? path, string home, string roaming, string? own, bool windows, Func<string, bool> exists)
    {
        string[] names = windows ? [$"{name}.exe", $"{name}.cmd"] : [name];
        var folders = (path ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(folder => folder.Trim('"'))
            .Where(Path.IsPathFullyQualified)
            .Append(Path.Combine(home, ".local", "bin"));
        if (windows)
        {
            folders = folders.Append(Path.Combine(roaming, "npm"));
            if (own is not null)
            {
                folders = folders.Append(own);
            }
        }

        return folders.SelectMany(folder => names.Select(file => Path.Combine(folder, file))).FirstOrDefault(exists);
    }
}
