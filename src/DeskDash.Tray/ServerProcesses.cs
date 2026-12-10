using System.Diagnostics;
using DeskDash.Core.Runtime;

namespace DeskDash.Tray;

/// <summary>A server process the tray started.</summary>
public interface IServerProcess : IDisposable
{
    int Id { get; }

    bool HasExited { get; }

    int ExitCode { get; }

    /// <summary>True when it exited within <paramref name="timeout"/>.</summary>
    Task<bool> WaitForExitAsync(TimeSpan timeout);

    void Kill();
}

/// <summary>Starting the server and checking processes; replaced in tests, which never start anything.</summary>
public interface IServerProcesses
{
    IServerProcess Start(string exe, IReadOnlyList<string> args, string workingDirectory);

    bool IsAlive(RunningServer server);
}

public sealed class ServerProcesses : IServerProcesses
{
    public IServerProcess Start(string exe, IReadOnlyList<string> args, string workingDirectory)
    {
        var start = new ProcessStartInfo(exe)
        {
            // No console window: the server writes its log to the data folder.
            CreateNoWindow = true,
            UseShellExecute = false,
            // appsettings.json and the admin panel's files are found from here.
            WorkingDirectory = workingDirectory,
        };
        foreach (var arg in args)
        {
            start.ArgumentList.Add(arg);
        }

        return new Child(Process.Start(start) ?? throw new InvalidOperationException($"{exe} did not start."));
    }

    public bool IsAlive(RunningServer server) => server.IsAlive();

    private sealed class Child(Process process) : IServerProcess
    {
        public int Id { get; } = process.Id;

        public bool HasExited => process.HasExited;

        public int ExitCode => process.ExitCode;

        public async Task<bool> WaitForExitAsync(TimeSpan timeout)
        {
            using var cancel = new CancellationTokenSource(timeout);
            try
            {
                await process.WaitForExitAsync(cancel.Token);
                return true;
            }
            catch (OperationCanceledException)
            {
                return false;
            }
        }

        public void Kill()
        {
            try
            {
                process.Kill(entireProcessTree: true);
            }
            catch (InvalidOperationException)
            {
                // Already gone.
            }
        }

        public void Dispose() => process.Dispose();
    }
}
