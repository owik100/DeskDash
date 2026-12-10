namespace DeskDash.Tray;

/// <summary>The words in the tray menu and its tooltip.</summary>
public static class TrayText
{
    /// <summary>The first, disabled line of the menu: "DeskDash: running on port 5267 · 1 device".</summary>
    public static string Status(ServerView view) => view.State switch
    {
        ServerState.Starting => "DeskDash: starting…",
        ServerState.Stopping => "DeskDash: stopping…",
        ServerState.Stopped => "DeskDash: stopped",
        _ => $"DeskDash: running{(view.Port is int port ? $" on port {port}" : "")}" +
             (view.Devices is int devices ? $" · {Devices(devices)}" : "") +
             (view.Ours ? "" : " (started elsewhere)"),
    };

    /// <summary>The tooltip: short (Windows cuts it at 127 characters).</summary>
    public static string Tooltip(ServerView view)
    {
        var text = Status(view);
        if (view.Problem is { } problem)
        {
            text += "\n" + problem;
        }

        return text.Length <= 120 ? text : text[..119] + "…";
    }

    public static string Devices(int count) => count == 1 ? "1 device" : $"{count} devices";

    /// <summary>
    /// The dot on the icon (Assets/tray-*.ico): "running" (green) when the server runs and answers; "busy" (yellow)
    /// while it starts or stops, or runs without answering; "stopped" (red).
    /// </summary>
    public static string Icon(ServerView view) => view.State switch
    {
        ServerState.Running when view.Problem is null => "running",
        ServerState.Stopped => "stopped",
        _ => "busy",
    };
}
