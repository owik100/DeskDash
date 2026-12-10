using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Runtime.CompilerServices;

namespace DeskDash.Server.Usb;

/// <summary>What the server asks of adb (Android platform-tools); the tests use a fake, so they never start adb.</summary>
public interface IAdb
{
    /// <summary>
    /// The adb program: <paramref name="configured"/> when set ("Usb:AdbPath"), else from PATH, ANDROID_HOME,
    /// ANDROID_SDK_ROOT or Android Studio's SDK folder. Null when there is none.
    /// </summary>
    string? Locate(string? configured);

    /// <summary>"adb start-server": starts the adb server (a background program shared with Android Studio, Expo...).</summary>
    Task StartServerAsync(string adb, CancellationToken cancellationToken);

    /// <summary>
    /// The connected devices, at once and on every change, from the running adb server, until it stops. Throws
    /// <see cref="AdbNotRunningException"/> when no adb server runs.
    /// </summary>
    IAsyncEnumerable<IReadOnlyList<AdbDevice>> TrackDevicesAsync(CancellationToken cancellationToken);

    /// <summary>"adb -s serial reverse tcp:port tcp:port": the phone's localhost:port reaches this computer's port.</summary>
    Task ReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken);

    /// <summary>"adb -s serial reverse --remove tcp:port".</summary>
    Task RemoveReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken);
}

/// <summary>
/// The real adb. Devices are watched over the adb server's socket, so no adb program keeps running for it; adb
/// itself runs only for start-server and reverse, and is never stopped by DeskDash (other programs share it).
/// </summary>
public sealed class Adb : IAdb
{
    private static readonly TimeSpan CommandTimeout = TimeSpan.FromSeconds(15);

    private static string FileName => OperatingSystem.IsWindows() ? "adb.exe" : "adb";

    public string? Locate(string? configured)
    {
        if (!string.IsNullOrWhiteSpace(configured))
        {
            var path = Environment.ExpandEnvironmentVariables(configured.Trim().Trim('"'));
            // A folder works too: platform-tools.
            if (Directory.Exists(path))
            {
                path = Path.Combine(path, FileName);
            }

            return File.Exists(path) ? Path.GetFullPath(path) : null;
        }

        var folders = (Environment.GetEnvironmentVariable("PATH") ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Concat(new[] { "ANDROID_HOME", "ANDROID_SDK_ROOT" }
                .Select(Environment.GetEnvironmentVariable)
                .Where(sdk => !string.IsNullOrEmpty(sdk))
                .Select(sdk => Path.Combine(sdk!, "platform-tools")))
            .Append(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Android", "Sdk", "platform-tools"));

        foreach (var folder in folders)
        {
            try
            {
                var candidate = Path.Combine(folder.Trim('"'), FileName);
                if (File.Exists(candidate))
                {
                    return Path.GetFullPath(candidate);
                }
            }
            catch (ArgumentException)
            {
                // A PATH entry with characters a path can't have.
            }
        }

        return null;
    }

    public async Task StartServerAsync(string adb, CancellationToken cancellationToken)
    {
        // Output not redirected: the adb server started by this command would inherit the pipes and keep them open.
        var start = new ProcessStartInfo(adb) { UseShellExecute = false, CreateNoWindow = true };
        start.ArgumentList.Add("start-server");
        using var process = Process.Start(start) ?? throw new AdbException($"{adb} could not be started.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new AdbException("adb start-server did not finish within 30 s.");
        }

        if (process.ExitCode != 0)
        {
            throw new AdbException($"adb start-server failed (exit code {process.ExitCode}).");
        }
    }

    public async IAsyncEnumerable<IReadOnlyList<AdbDevice>> TrackDevicesAsync([EnumeratorCancellation] CancellationToken cancellationToken)
    {
        using var client = new TcpClient();
        try
        {
            await client.ConnectAsync(IPAddress.Loopback, AdbProtocol.ServerPort(), cancellationToken);
        }
        catch (SocketException ex)
        {
            throw new AdbNotRunningException($"No adb server on port {AdbProtocol.ServerPort()} ({ex.SocketErrorCode}).");
        }

        var stream = client.GetStream();
        await stream.WriteAsync(AdbProtocol.Request(AdbProtocol.TrackDevices), cancellationToken);
        await foreach (var devices in AdbProtocol.ReadDeviceListsAsync(stream, cancellationToken))
        {
            yield return devices;
        }
    }

    public Task ReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken) =>
        RunAsync(adb, ["-s", serial, "reverse", $"tcp:{port}", $"tcp:{port}"], cancellationToken);

    public Task RemoveReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken) =>
        RunAsync(adb, ["-s", serial, "reverse", "--remove", $"tcp:{port}"], cancellationToken);

    /// <summary>Runs a short adb command; a non-zero exit code throws with adb's own message.</summary>
    private static async Task RunAsync(string adb, string[] arguments, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo(adb)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        foreach (var argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start) ?? throw new AdbException($"{adb} could not be started.");
        var output = process.StandardOutput.ReadToEndAsync(cancellationToken);
        var error = process.StandardError.ReadToEndAsync(cancellationToken);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(CommandTimeout);
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            // Only this command, the one DeskDash started; the adb server stays.
            process.Kill();
            if (cancellationToken.IsCancellationRequested)
            {
                throw;
            }

            throw new AdbException($"adb {string.Join(' ', arguments)} did not finish within {CommandTimeout.TotalSeconds} s.");
        }

        if (process.ExitCode != 0)
        {
            // The text is read only for the message, and not waited for long: a program adb left running may hold it.
            var text = await Task.WhenAny(Task.WhenAll(output, error), Task.Delay(1000, cancellationToken)) is Task<string[]> both
                ? string.Join(' ', both.Result.Select(t => t.Trim()).Where(t => t.Length > 0))
                : "";
            throw new AdbException(text.Length > 0 ? text : $"adb {string.Join(' ', arguments)} failed (exit code {process.ExitCode}).");
        }
    }
}
