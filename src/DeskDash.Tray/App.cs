using System.Diagnostics;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Platform;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using Avalonia.Threading;

namespace DeskDash.Tray;

/// <summary>
/// No windows, only the tray icon and its menu. On start it starts the server unless one runs already; Quit stops the
/// server the tray started (one started elsewhere, e.g. from Visual Studio, keeps running).
/// </summary>
public sealed class App(TrayOptions options) : Application
{
    private static readonly TimeSpan RefreshEvery = TimeSpan.FromSeconds(3);

    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(3) };
    private readonly Dictionary<string, WindowIcon> _icons = [];
    private string? _iconShown;
    private ServerControl? _control;
    private ServerApi? _api;
    private Autostart? _autostart;
    private TrayIcon? _tray;
    private NativeMenuItem? _status;
    private NativeMenuItem? _problem;
    private NativeMenuItem? _open;
    private NativeMenuItem? _start;
    private NativeMenuItem? _stop;
    private NativeMenuItem? _restart;
    private NativeMenuItem? _login;
    private bool _quitting;

    /// <summary>The look of the tray menu, which Windows gets drawn by Avalonia; light or dark as the system is.</summary>
    public override void Initialize()
    {
        Styles.Add(new FluentTheme());
        RequestedThemeVariant = ThemeVariant.Default;
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is not IClassicDesktopStyleApplicationLifetime desktop)
        {
            return;
        }

        _api = new ServerApi(_http, options.AdminKeyFile);
        _control = new ServerControl(options, new ServerProcesses(), _api, TimeProvider.System);
        _autostart = new Autostart(Autostart.SystemRunKey(), Autostart.CommandFor(Environment.ProcessPath ?? "DeskDash.Tray", options));

        _tray = new TrayIcon
        {
            ToolTipText = "DeskDash",
            Menu = BuildMenu(desktop),
            IsVisible = true,
        };
        _tray.Clicked += (_, _) => OpenPanel();
        TrayIcon.SetIcons(this, [_tray]);

        _control.Changed += view => Dispatcher.UIThread.Post(() => Show(view));
        desktop.Exit += (_, _) => StopOnExit();
        Show(_control.View);

        var timer = new DispatcherTimer { Interval = RefreshEvery };
        timer.Tick += (_, _) => Run(c => c.RefreshAsync());
        timer.Start();

        // After login the server runs by itself: start it unless one runs already.
        Run(c => c.StartAsync());
        base.OnFrameworkInitializationCompleted();
    }

    private NativeMenu BuildMenu(IClassicDesktopStyleApplicationLifetime desktop)
    {
        _status = new NativeMenuItem("DeskDash") { IsEnabled = false };
        _problem = new NativeMenuItem("") { IsEnabled = false, IsVisible = false };
        _open = Item("Open admin panel", OpenPanel);
        _start = Item("Start server", () => Run(c => c.StartAsync()));
        _stop = Item("Stop server", () => Run(c => c.StopAsync()));
        _restart = Item("Restart server", () => Run(c => c.RestartAsync()));
        _login = new NativeMenuItem("Run at login")
        {
            ToggleType = MenuItemToggleType.CheckBox,
            IsVisible = _autostart!.Supported,
        };
        _login.Click += (_, _) => ToggleAutostart();

        var menu = new NativeMenu();
        foreach (var item in new NativeMenuItemBase[]
                 {
                     _status, _problem, new NativeMenuItemSeparator(),
                     _open, Item("Open logs folder", OpenLogs), new NativeMenuItemSeparator(),
                     _start, _stop, _restart, new NativeMenuItemSeparator(),
                     _login, Item("Quit", () => _ = QuitAsync(desktop)),
                 })
        {
            menu.Add(item);
        }

        return menu;
    }

    private static NativeMenuItem Item(string header, Action click)
    {
        var item = new NativeMenuItem(header);
        item.Click += (_, _) => click();
        return item;
    }

    private void Show(ServerView view)
    {
        var control = _control!;
        _status!.Header = TrayText.Status(view);
        _problem!.Header = view.Problem ?? "";
        _problem.IsVisible = view.Problem is not null;
        _open!.IsEnabled = view.State == ServerState.Running && view.Port is not null;
        _start!.IsEnabled = control.CanStart;
        _stop!.IsEnabled = control.CanStop;
        _restart!.IsEnabled = control.CanStop;
        _login!.IsChecked = _autostart!.IsOn;
        _tray!.ToolTipText = TrayText.Tooltip(view);

        var icon = TrayText.Icon(view);
        if (icon != _iconShown)
        {
            if (!_icons.TryGetValue(icon, out var image))
            {
                image = new WindowIcon(AssetLoader.Open(new Uri($"avares://DeskDash.Tray/Assets/tray-{icon}.ico")));
                _icons[icon] = image;
            }

            _tray.Icon = image;
            _iconShown = icon;
        }
    }

    private void Run(Func<ServerControl, Task> action)
    {
        if (_quitting)
        {
            return;
        }

        _ = Task.Run(async () =>
        {
            try
            {
                await action(_control!);
            }
            catch (Exception ex)
            {
                Trace.TraceError($"DeskDash tray: {ex}");
            }
        });
    }

    private void OpenPanel()
    {
        if (_control!.View is { State: ServerState.Running, Port: int port })
        {
            Open(_api!.PanelUrl(port));
        }
    }

    private void OpenLogs()
    {
        Directory.CreateDirectory(options.LogsDirectory);
        Open(options.LogsDirectory);
    }

    private void ToggleAutostart()
    {
        try
        {
            _autostart!.Set(!_autostart.IsOn);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException)
        {
            Trace.TraceError($"DeskDash tray: can't change Run at login: {ex.Message}");
        }

        _login!.IsChecked = _autostart!.IsOn;
    }

    private async Task QuitAsync(IClassicDesktopStyleApplicationLifetime desktop)
    {
        if (_quitting)
        {
            return;
        }

        _quitting = true;
        _status!.Header = "DeskDash: closing…";
        await Task.Run(() => _control!.StopAsync());
        _tray!.IsVisible = false;
        desktop.Shutdown();
    }

    /// <summary>Windows signing out, or the tray closed another way: the server it started goes too.</summary>
    private void StopOnExit()
    {
        if (!_quitting && _control!.CanStop)
        {
            _control.StopAsync().Wait(ServerControl.StopTimeout + TimeSpan.FromSeconds(2));
        }

        _control!.Dispose();
        _http.Dispose();
    }

    private static void Open(string target)
    {
        try
        {
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true })?.Dispose();
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Trace.TraceError($"DeskDash tray: can't open {target}: {ex.Message}");
        }
    }
}
