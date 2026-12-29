using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using DeskDash.Core.Apps;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows.Apps;

/// <summary>Starts apps through the Windows shell, as a click in the Start menu does, and tells which of them run.</summary>
public sealed class WindowsAppLauncher(TimeProvider time) : IAppLauncher
{
    /// <summary>The icon's width and height: sharp at about 60 dp on a phone, and what most programs have.</summary>
    private const int IconSize = 192;

    /// <summary>
    /// The shell answers once the program has started, or when the user has answered a question about it on the PC's screen
    /// (administrator rights). The device is not kept waiting for that.
    /// </summary>
    private static readonly TimeSpan MostWait = TimeSpan.FromSeconds(5);

    /// <summary>An update can move a program to another folder: what a shortcut leads to is looked up again after this.</summary>
    private static readonly TimeSpan IdentityAge = TimeSpan.FromMinutes(5);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, (AppIdentity? Identity, DateTimeOffset At)> _identities = new(StringComparer.OrdinalIgnoreCase);

    public IReadOnlyList<InstalledApp> Installed()
    {
        try
        {
            return StaThread.Run(ShellItems.StartMenu);
        }
        catch (Exception ex) when (ex is COMException or InvalidCastException)
        {
            throw new PlatformException($"The apps of the Start menu could not be read: {ex.Message}", ex);
        }
    }

    public bool Exists(string target) => AppTarget.KindOf(target) switch
    {
        AppKind.File => Path.Exists(target),
        AppKind.StartMenu => StaThread.Run(() => IdentityOf(target)) is not null,
        _ => false,
    };

    public IReadOnlySet<string> Running(IReadOnlyCollection<string> targets)
    {
        var running = new HashSet<string>(StringComparer.Ordinal);
        if (targets.Count == 0)
        {
            return running;
        }

        return StaThread.Run(() =>
        {
            var processes = RunningApps.Processes();
            var windows = RunningApps.Windows();
            foreach (var target in targets)
            {
                if (IdentityOf(target) is { } app && AppMatch.Runs(app, processes, windows))
                {
                    running.Add(target);
                }
            }

            return running;
        });
    }

    public bool Show(string target) => StaThread.Run(() =>
    {
        if (IdentityOf(target) is not { } app || AppMatch.Window(app, RunningApps.Processes(), RunningApps.Windows()) is not { } window)
        {
            return false;
        }

        return Foreground.Bring(window.Handle)
            ? true
            : throw new PlatformException("It runs already, but Windows did not let it come to the front. It blinks on the taskbar of the PC.");
    });

    public void Start(string target, string? arguments)
    {
        // The shell opens whatever it is given, commands and addresses of its own too: only these may get to it.
        if (AppTarget.KindOf(target) is not (AppKind.File or AppKind.StartMenu))
        {
            throw new PlatformException("Only apps, files and folders can be opened");
        }

        if (!Exists(target))
        {
            throw new PlatformException("It is not on the PC any more");
        }

        var start = new ProcessStartInfo(target) { UseShellExecute = true };
        if (AppTarget.TakesArguments(target))
        {
            start.Arguments = arguments ?? "";
        }

        if (AppTarget.KindOf(target) == AppKind.File && !AppTarget.IsShortcut(target))
        {
            // Where a click on the file starts it too: some programs look for their files there (OBS), and most scripts.
            start.WorkingDirectory = Path.GetDirectoryName(target) ?? "";
        }

        try
        {
            StaThread.Run(() =>
            {
                Foreground.Allow();
                Process.Start(start)?.Dispose();
            }, MostWait);
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == Cancelled)
        {
            throw new PlatformException("It was not started: the question on the PC was answered with no", ex);
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException)
        {
            throw new PlatformException($"It could not be started: {ex.Message}", ex);
        }
    }

    /// <summary>ERROR_CANCELLED: no administrator rights given.</summary>
    private const int Cancelled = 1223;

    public AppIcon? GetIcon(string target)
    {
        if (AppTarget.KindOf(target) is not (AppKind.File or AppKind.StartMenu))
        {
            return null;
        }

        return StaThread.Run(() =>
        {
            var bitmap = ShellItems.Icon(target, IconSize);
            if (bitmap == 0)
            {
                return null;
            }

            try
            {
                return IconPng.Encode(bitmap) is { } png ? new AppIcon(png, "image/png") : null;
            }
            catch (Exception ex) when (ex is COMException or TimeoutException)
            {
                return null;
            }
            finally
            {
                IconPng.DeleteObject(bitmap);
            }
        });
    }

    /// <summary>On an STA thread.</summary>
    private AppIdentity? IdentityOf(string target)
    {
        var now = time.GetUtcNow();
        lock (_gate)
        {
            if (_identities.TryGetValue(target, out var known) && now - known.At < IdentityAge && now >= known.At)
            {
                return known.Identity;
            }
        }

        var identity = ShellItems.Identify(target);
        lock (_gate)
        {
            // One that is not there may be installed any moment: looked for again each time.
            if (identity is null)
            {
                _identities.Remove(target);
            }
            else
            {
                _identities[target] = (identity, now);
            }
        }

        return identity;
    }
}
