using DeskDash.Core.Runtime;

namespace DeskDash.Tray;

/// <summary>
/// What the tray works with: the data folder (as the server's, or --datadir) and the server program (next to the
/// tray, or --server).
/// </summary>
public sealed record TrayOptions(string DataDirectory, bool DataDirectoryGiven, string? ServerExe)
{
    public string RunningFile => DataFolder.Running(DataDirectory);

    public string SettingsFile => DataFolder.Settings(DataDirectory);

    public string AdminKeyFile => DataFolder.AdminKey(DataDirectory);

    public string LogsDirectory => DataFolder.Logs(DataDirectory);

    /// <summary>--server &lt;path&gt; and --datadir &lt;path&gt;; anything else is left out.</summary>
    public static TrayOptions Parse(IReadOnlyList<string> args, string trayDirectory)
    {
        string? server = null;
        string? data = null;
        for (var i = 0; i + 1 < args.Count; i++)
        {
            if (args[i].Equals("--server", StringComparison.OrdinalIgnoreCase))
            {
                server = Path.GetFullPath(args[++i]);
            }
            else if (args[i].Equals("--datadir", StringComparison.OrdinalIgnoreCase))
            {
                data = Path.GetFullPath(args[++i]);
            }
        }

        return new TrayOptions(data ?? DataFolder.Default(), data is not null, server ?? ServerLocator.Find(trayDirectory));
    }
}

/// <summary>Finds DeskDash.Server: next to the tray (an installed copy), or the build in the repository while developing.</summary>
public static class ServerLocator
{
    public static string ExeName => OperatingSystem.IsWindows() ? "DeskDash.Server.exe" : "DeskDash.Server";

    public static string? Find(string trayDirectory)
    {
        var beside = Path.Combine(trayDirectory, ExeName);
        if (File.Exists(beside))
        {
            return beside;
        }

        // Developing: the tray runs from src/DeskDash.Tray/bin/<config>/<tfm>; the server's build of the same
        // configuration, the newest when there are several.
        for (var folder = new DirectoryInfo(trayDirectory); folder is not null; folder = folder.Parent)
        {
            if (!File.Exists(Path.Combine(folder.FullName, "DeskDash.slnx")))
            {
                continue;
            }

            var bin = Path.Combine(folder.FullName, "src", "DeskDash.Server", "bin");
            if (!Directory.Exists(bin))
            {
                return null;
            }

            var configuration = Configuration(trayDirectory);
            return Directory.EnumerateFiles(bin, ExeName, SearchOption.AllDirectories)
                .Where(f => configuration is null || f.Contains($"{Path.DirectorySeparatorChar}{configuration}{Path.DirectorySeparatorChar}", StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(File.GetLastWriteTimeUtc)
                .FirstOrDefault();
        }

        return null;
    }

    /// <summary>
    /// Where the server runs from: its own folder, or for a build in the repository its project folder, as in Visual
    /// Studio (the admin panel's files are in wwwroot there, not in bin).
    /// </summary>
    public static string WorkingDirectoryFor(string exe)
    {
        var folder = Path.GetDirectoryName(Path.GetFullPath(exe))!;
        for (var current = new DirectoryInfo(folder); current?.Parent is not null; current = current.Parent)
        {
            if (current.Name.Equals("bin", StringComparison.OrdinalIgnoreCase) &&
                File.Exists(Path.Combine(current.Parent.FullName, "DeskDash.Server.csproj")))
            {
                return current.Parent.FullName;
            }
        }

        return folder;
    }

    private static string? Configuration(string trayDirectory)
    {
        var parts = trayDirectory.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        return parts.FirstOrDefault(p => p is "Debug" or "Release");
    }
}
