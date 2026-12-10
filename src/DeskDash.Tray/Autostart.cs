using Microsoft.Win32;

namespace DeskDash.Tray;

/// <summary>A value in the per-user list of programs Windows starts at login; replaced in tests.</summary>
public interface IRunKey
{
    string? Get(string name);

    void Set(string name, string value);

    void Delete(string name);
}

/// <summary>
/// "Run at login": the tray in HKCU\Software\Microsoft\Windows\CurrentVersion\Run (no admin rights needed). Linux
/// and macOS get theirs in phase 9; there <see cref="Supported"/> is false.
/// </summary>
public sealed class Autostart(IRunKey? runKey, string command)
{
    public const string ValueName = "DeskDash";

    public bool Supported => runKey is not null;

    /// <summary>On when the entry starts this tray (an entry for a copy elsewhere counts as off).</summary>
    public bool IsOn => runKey?.Get(ValueName) is { } value && string.Equals(value, command, StringComparison.OrdinalIgnoreCase);

    public void Set(bool on)
    {
        if (runKey is null)
        {
            return;
        }

        if (on)
        {
            runKey.Set(ValueName, command);
        }
        else
        {
            runKey.Delete(ValueName);
        }
    }

    /// <summary>The tray in quotes, with --datadir when the tray was given one.</summary>
    public static string CommandFor(string trayExe, TrayOptions options) =>
        options.DataDirectoryGiven ? $"\"{trayExe}\" --datadir \"{options.DataDirectory}\"" : $"\"{trayExe}\"";

    /// <summary>The real Run key on Windows; null elsewhere.</summary>
    public static IRunKey? SystemRunKey() => OperatingSystem.IsWindows() ? new WindowsRunKey() : null;

    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    private sealed class WindowsRunKey : IRunKey
    {
        private const string Path = @"Software\Microsoft\Windows\CurrentVersion\Run";

        public string? Get(string name)
        {
            using var key = Registry.CurrentUser.OpenSubKey(Path);
            return key?.GetValue(name) as string;
        }

        public void Set(string name, string value)
        {
            using var key = Registry.CurrentUser.CreateSubKey(Path);
            key.SetValue(name, value, RegistryValueKind.String);
        }

        public void Delete(string name)
        {
            using var key = Registry.CurrentUser.OpenSubKey(Path, writable: true);
            key?.DeleteValue(name, throwOnMissingValue: false);
        }
    }
}
