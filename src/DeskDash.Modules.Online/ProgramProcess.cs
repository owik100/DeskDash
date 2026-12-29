using System.Diagnostics;
using System.Text;

namespace DeskDash.Modules.Online;

/// <summary>A command line program started for a moment, without a window, to answer something.</summary>
internal static class ProgramProcess
{
    /// <summary>For closing by itself once its input ends.</summary>
    private static readonly TimeSpan CloseTimeout = TimeSpan.FromSeconds(3);

    /// <exception cref="IOException">It could not be started.</exception>
    public static Process Start(string path, IEnumerable<string> arguments, IEnumerable<string> leftOut, IEnumerable<(string Name, string Value)> settings)
    {
        var start = new ProcessStartInfo(path)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
            // Not a project of the user: whatever the program reads from the folder it is started in is not there.
            WorkingDirectory = Path.GetTempPath(),
        };
        foreach (var argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        foreach (var name in leftOut)
        {
            start.Environment.Remove(name);
        }

        foreach (var (name, value) in settings)
        {
            start.Environment[name] = value;
        }

        try
        {
            return Process.Start(start) ?? throw new IOException($"{path} could not be started.");
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            throw new IOException($"{path} could not be started ({ex.Message}).", ex);
        }
    }

    /// <summary>All it writes until it ends by itself: its output and its errors.</summary>
    /// <exception cref="IOException">It could not be started.</exception>
    /// <exception cref="TimeoutException">It did not end in time, and was stopped.</exception>
    public static (string Output, string Errors) ReadAll(
        string path, IEnumerable<string> arguments, IEnumerable<string> leftOut, IEnumerable<(string Name, string Value)> settings, TimeSpan timeout)
    {
        using var process = Start(path, arguments, leftOut, settings);
        using var over = new CancellationTokenSource(timeout);
        using var stop = over.Token.Register(() => Stop(process));
        process.StandardInput.Close();
        var errors = process.StandardError.ReadToEndAsync(CancellationToken.None);
        var output = process.StandardOutput.ReadToEnd();
        var said = errors.GetAwaiter().GetResult();
        return over.IsCancellationRequested ? throw new TimeoutException() : (output, said);
    }

    /// <summary>The end of its input ends it; if not, it is stopped, only the one started here.</summary>
    public static async Task CloseAsync(Process process)
    {
        try
        {
            process.StandardInput.Close();
        }
        catch (IOException)
        {
            // Gone already.
        }

        using var timeout = new CancellationTokenSource(CloseTimeout);
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            Stop(process);
        }
    }

    public static void Stop(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception or AggregateException)
        {
            // It ended meanwhile.
        }
    }
}
