namespace DeskDash.Core.Platform;

/// <summary>Opens a web page in this computer's default browser, for a device that controls it.</summary>
public interface ILinkOpener
{
    /// <summary>Opens <paramref name="address"/>, http or https. Throws <see cref="PlatformException"/> when it can't.</summary>
    void Open(Uri address);
}
