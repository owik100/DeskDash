using Avalonia;
using Avalonia.Controls;

namespace DeskDash.Tray;

public static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        var options = TrayOptions.Parse(args, AppContext.BaseDirectory);

        // One tray per user and data folder: a second start (e.g. twice from the Start menu) just ends.
        using var single = new Mutex(initiallyOwned: true, MutexName(options), out var first);
        if (!first)
        {
            return 0;
        }

        return BuildAvaloniaApp(options).StartWithClassicDesktopLifetime(args, ShutdownMode.OnExplicitShutdown);
    }

    /// <summary>Also used by the Avalonia designer; no windows to design, though.</summary>
    public static AppBuilder BuildAvaloniaApp() => BuildAvaloniaApp(TrayOptions.Parse([], AppContext.BaseDirectory));

    private static AppBuilder BuildAvaloniaApp(TrayOptions options) =>
        AppBuilder.Configure(() => new App(options))
            .UsePlatformDetect()
            // Only a small menu to draw: no graphics driver loaded into the process for it, which takes tens of MB.
            .With(new Win32PlatformOptions { RenderingMode = [Win32RenderingMode.Software] })
            .LogToTrace();

    internal static string MutexName(TrayOptions options) =>
        "Local\\DeskDash.Tray." + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(options.DataDirectory.ToUpperInvariant())))[..16];
}
