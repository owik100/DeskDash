namespace DeskDash.Platform.Windows.Apps;

/// <summary>Which processes and windows are an app's: by its id where they have one, else by the program's path.</summary>
public static class AppMatch
{
    public static IReadOnlyList<RunningProcess> Processes(AppIdentity app, IReadOnlyList<RunningProcess> processes) =>
        [.. processes.Where(p => Same(p.AppId, app.AppId) || Same(p.Path, app.Path))];

    /// <summary>Programs that others start in the background all the time: they are said to run only with a window of their own.</summary>
    private static readonly string[] Shells = ["cmd.exe", "powershell.exe", "pwsh.exe"];

    public static bool Runs(AppIdentity app, IReadOnlyList<RunningProcess> processes, IReadOnlyList<AppWindow> windows) =>
        Window(app, processes, windows) is not null || (!IsShell(app) && Processes(app, processes).Count > 0);

    private static bool IsShell(AppIdentity app) => Shells.Contains(Path.GetFileName(app.Path ?? app.AppId), StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The window to bring forward, the first of them: used last. A window with an id of another app is not this one's even
    /// when the process is: a web app installed from a browser runs in the browser.
    /// </summary>
    public static AppWindow? Window(AppIdentity app, IReadOnlyList<RunningProcess> processes, IReadOnlyList<AppWindow> windows)
    {
        var ids = Processes(app, processes).Select(p => p.Id).ToHashSet();
        return windows.FirstOrDefault(w => Same(w.AppId, app.AppId)) ?? windows.FirstOrDefault(w => ids.Contains(w.ProcessId) && (w.AppId is null || app.AppId is null));
    }

    private static bool Same(string? one, string? other) => one is not null && string.Equals(one, other, StringComparison.OrdinalIgnoreCase);
}
