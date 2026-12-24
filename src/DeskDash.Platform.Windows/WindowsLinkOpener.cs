using System.ComponentModel;
using System.Diagnostics;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows;

/// <summary>Opens a web page in the default browser, in the session of the user running the server.</summary>
public sealed class WindowsLinkOpener : ILinkOpener
{
    public void Open(Uri address)
    {
        // The shell opens whatever it is given, programs too: nothing but a web address may get to it.
        if (address.Scheme != Uri.UriSchemeHttp && address.Scheme != Uri.UriSchemeHttps)
        {
            throw new PlatformException("Only web pages can be opened");
        }

        try
        {
            Process.Start(new ProcessStartInfo(address.AbsoluteUri) { UseShellExecute = true })?.Dispose();
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException)
        {
            throw new PlatformException($"The browser of the PC could not be opened: {ex.Message}", ex);
        }
    }
}
