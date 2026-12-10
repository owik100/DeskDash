namespace DeskDash.Server.Hosting;

/// <summary>Where the server keeps the user's files: settings.json, devices.json and the dashboards folder.</summary>
public sealed record AppPaths(string DataDirectory)
{
    public string SettingsFile => Path.Combine(DataDirectory, "settings.json");

    public string DashboardsDirectory => Path.Combine(DataDirectory, "dashboards");

    /// <summary>The paired devices, with their token hashes.</summary>
    public string DevicesFile => Path.Combine(DataDirectory, "devices.json");

    /// <summary>The server's log files, one a day (see Logs.FileLoggerProvider).</summary>
    public string LogsDirectory => Path.Combine(DataDirectory, "logs");

    /// <summary>Written while the server runs: its process and port, for the tray (see RunningServer).</summary>
    public string RunningFile => Path.Combine(DataDirectory, DeskDash.Core.Runtime.RunningServer.FileName);

    /// <summary>The admin key the panel opens with (see AdminKey).</summary>
    public string AdminKeyFile => Path.Combine(DataDirectory, "admin.key");

    /// <summary>
    /// Windows: %APPDATA%\DeskDash; macOS: ~/Library/Application Support/DeskDash;
    /// Linux: $XDG_CONFIG_HOME/deskdash, or ~/.config/deskdash.
    /// </summary>
    public static string DefaultDataDirectory()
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
}
