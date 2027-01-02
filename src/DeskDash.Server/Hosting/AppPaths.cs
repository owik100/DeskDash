using DeskDash.Core.Runtime;

namespace DeskDash.Server.Hosting;

/// <summary>Where the server keeps the user's files: settings.json, devices.json, feeds.json, channels.json, calendars.json, apps.json, obs.json, youtube.json, twitch.json and the dashboards folder.</summary>
public sealed record AppPaths(string DataDirectory)
{
    public string SettingsFile => DataFolder.Settings(DataDirectory);

    public string DashboardsDirectory => Path.Combine(DataDirectory, "dashboards");

    /// <summary>The paired devices, with their token hashes.</summary>
    public string DevicesFile => Path.Combine(DataDirectory, "devices.json");

    /// <summary>The news feeds added in the editor, with their addresses.</summary>
    public string FeedsFile => Path.Combine(DataDirectory, "feeds.json");

    /// <summary>The channels whose followers a widget can show, added in the editor.</summary>
    public string ChannelsFile => Path.Combine(DataDirectory, "channels.json");

    /// <summary>The user's key of the YouTube Data API, encrypted.</summary>
    public string YouTubeFile => Path.Combine(DataDirectory, "youtube.json");

    /// <summary>What keeps DeskDash connected to the user's Twitch account, encrypted.</summary>
    public string TwitchFile => Path.Combine(DataDirectory, "twitch.json");

    /// <summary>The calendars added in the editor, with their addresses encrypted.</summary>
    public string CalendarsFile => Path.Combine(DataDirectory, "calendars.json");

    /// <summary>The apps and web pages a device may open on this computer, added in the panel.</summary>
    public string AppsFile => Path.Combine(DataDirectory, "apps.json");

    /// <summary>The keyboard shortcuts devices may press (<see cref="Core.Shortcuts.ShortcutList"/>).</summary>
    public string ShortcutsFile => Path.Combine(DataDirectory, "shortcuts.json");

    /// <summary>The pictures the user gave some of them in place of their icons.</summary>
    public string AppIconsDirectory => Path.Combine(DataDirectory, "app-icons");

    /// <summary>The port and password of OBS, the password encrypted.</summary>
    public string ObsFile => Path.Combine(DataDirectory, "obs.json");

    /// <summary>The server's log files, one a day (see Logs.FileLoggerProvider).</summary>
    public string LogsDirectory => DataFolder.Logs(DataDirectory);

    /// <summary>Written while the server runs: its process and port, for the tray (see RunningServer).</summary>
    public string RunningFile => DataFolder.Running(DataDirectory);

    /// <summary>The admin key the panel opens with (see AdminKey).</summary>
    public string AdminKeyFile => DataFolder.AdminKey(DataDirectory);

    /// <summary>The HTTPS certificate with its private key, encrypted for this Windows user (see ServerCertificate).</summary>
    public string CertificateFile => Path.Combine(DataDirectory, "certificate.dat");

    /// <summary>%APPDATA%\DeskDash on Windows; see <see cref="DataFolder.Default"/>.</summary>
    public static string DefaultDataDirectory() => DataFolder.Default();
}
