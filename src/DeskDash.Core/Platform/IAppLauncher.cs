namespace DeskDash.Core.Platform;

/// <param name="Target">What <see cref="IAppLauncher"/> starts it by.</param>
public sealed record InstalledApp(string Name, string Target);

/// <param name="ContentType">"image/png".</param>
public sealed record AppIcon(byte[] Bytes, string ContentType);

/// <summary>
/// Starts programs on this computer, in the session of the user running the server and with that user's rights. A target
/// is an app of the Start menu, as <see cref="Installed"/> gives it, or the full path of a file or a folder
/// (see <c>Apps.AppTarget</c>); nothing else is opened. Which ones may be started is for the caller to know.
/// </summary>
public interface IAppLauncher
{
    /// <summary>The apps of the Start menu, by name.</summary>
    IReadOnlyList<InstalledApp> Installed();

    /// <summary>Whether the target is on this computer now.</summary>
    bool Exists(string target);

    /// <summary>Those of the targets that run now. One it can't tell about (a shortcut that only passes the start on) is left out.</summary>
    IReadOnlySet<string> Running(IReadOnlyCollection<string> targets);

    /// <summary>
    /// Brings the window of a running app to the front. False when it has none to bring: it does not run, or only in the
    /// background. Throws <see cref="PlatformException"/> when there is one but the system does not let it come forward.
    /// </summary>
    bool Show(string target);

    /// <summary>Starts the app. Throws <see cref="PlatformException"/> when it can't be started.</summary>
    /// <param name="arguments">Command line arguments, for a program or a batch file only.</param>
    void Start(string target, string? arguments);

    /// <summary>Its icon; null when there is none.</summary>
    AppIcon? GetIcon(string target);
}
