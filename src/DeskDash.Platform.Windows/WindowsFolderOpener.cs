using System.ComponentModel;
using System.Diagnostics;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows;

/// <summary>Opens a folder in File Explorer, in the session of the user running the server.</summary>
public sealed class WindowsFolderOpener : IFolderOpener
{
    public void Open(string path)
    {
        try
        {
            // The shell opens a folder in Explorer; the path is passed as the file to open, never as a command line.
            Process.Start(new ProcessStartInfo(path) { UseShellExecute = true })?.Dispose();
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException)
        {
            throw new PlatformException($"File Explorer could not open {path}: {ex.Message}", ex);
        }
    }
}
