namespace DeskDash.Core.Runtime;

/// <summary>Where the server keeps the user's files unless told otherwise (--DataDir); the tray looks there too.</summary>
public static class DataFolder
{
    /// <summary>
    /// Windows: %APPDATA%\DeskDash; macOS: ~/Library/Application Support/DeskDash;
    /// Linux: $XDG_CONFIG_HOME/deskdash, or ~/.config/deskdash.
    /// </summary>
    public static string Default()
    {
        if (OperatingSystem.IsWindows())
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "DeskDash");
        }

        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (OperatingSystem.IsMacOS())
        {
            return Path.Combine(home, "Library", "Application Support", "DeskDash");
        }

        var config = Environment.GetEnvironmentVariable("XDG_CONFIG_HOME");
        return Path.Combine(string.IsNullOrEmpty(config) ? Path.Combine(home, ".config") : config, "deskdash");
    }

    /// <summary>The user's settings (port, LibreHardwareMonitor, USB, logs).</summary>
    public static string Settings(string dataDirectory) => Path.Combine(dataDirectory, "settings.json");

    /// <summary>The server's log files, one a day.</summary>
    public static string Logs(string dataDirectory) => Path.Combine(dataDirectory, "logs");

    /// <summary>The admin key the panel and the admin API open with.</summary>
    public static string AdminKey(string dataDirectory) => Path.Combine(dataDirectory, "admin.key");

    /// <summary>Written while the server runs (see <see cref="RunningServer"/>).</summary>
    public static string Running(string dataDirectory) => Path.Combine(dataDirectory, RunningServer.FileName);
}
