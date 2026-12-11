namespace DeskDash.Core.Platform;

/// <summary>
/// Shows a folder of this computer in its file manager (Windows: File Explorer), for the admin panel's buttons such as
/// "Open dashboards folder": a page in the browser can't open folders itself.
/// </summary>
public interface IFolderOpener
{
    /// <summary>Opens <paramref name="path"/>, which exists. Throws <see cref="PlatformException"/> when it can't.</summary>
    void Open(string path);
}
