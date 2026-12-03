using System.Security.Principal;

namespace DeskDash.Platform.Windows;

public static class WindowsElevation
{
    /// <summary>Whether the current process runs with administrator rights (elevated).</summary>
    public static bool IsElevated()
    {
        using var identity = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
    }
}
