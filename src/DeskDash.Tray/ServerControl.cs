using DeskDash.Core.Runtime;

namespace DeskDash.Tray;

public enum ServerState
{
    Stopped,
    Starting,
    Running,
    Stopping,
}

/// <summary>What the tray shows.</summary>
/// <param name="Ours">Started by this tray: only then Stop and Restart (a server from Visual Studio is left alone).</param>
/// <param name="Devices">Connected devices, when the server answered.</param>
/// <param name="Problem">Why it stopped or can't start, or that it does not answer.</param>
public sealed record ServerView(
    ServerState State,
    bool Ours = false,
    int? Port = null,
    string? Version = null,
    int? Devices = null,
    string? Problem = null);

/// <summary>
/// Starts and stops the server and keeps <see cref="View"/> up to date. A server runs when running.json in the data
/// folder names a live process; it is this tray's when that is the process the tray started. Call
/// <see cref="RefreshAsync"/> every few seconds.
/// </summary>
public sealed class ServerControl(TrayOptions options, IServerProcesses processes, IServerApi api, TimeProvider time) : IDisposable
{
    /// <summary>How long a started server has to write running.json.</summary>
    public static readonly TimeSpan StartTimeout = TimeSpan.FromSeconds(60);

    /// <summary>How long a server asked to stop has before it is ended.</summary>
    public static readonly TimeSpan StopTimeout = TimeSpan.FromSeconds(10);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private IServerProcess? _child;
    private DateTimeOffset _startedAt;

    public ServerView View { get; private set; } = new(ServerState.Stopped);

    /// <summary>Raised when <see cref="View"/> changes, on whatever thread changed it.</summary>
    public event Action<ServerView>? Changed;

    public bool CanStart => View.State == ServerState.Stopped;

    public bool CanStop => View.Ours && View.State is ServerState.Running or ServerState.Starting;

    public async Task RefreshAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            await RefreshCoreAsync(cancellationToken);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Starts the server unless one runs already (also one started elsewhere).</summary>
    public async Task StartAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            await RefreshCoreAsync(cancellationToken);
            if (!CanStart)
            {
                return;
            }

            if (options.ServerExe is null || !File.Exists(options.ServerExe))
            {
                Set(new ServerView(ServerState.Stopped, Problem: options.ServerExe is null
                    ? $"{ServerLocator.ExeName} not found: put it next to the tray, or start the tray with --server <path>."
                    : $"{options.ServerExe} not found."));
                return;
            }

            try
            {
                // The server stops by itself when this tray ends, however it ends.
                _child = processes.Start(
                    options.ServerExe,
                    ["--DataDir", options.DataDirectory, "--ParentProcessId", Environment.ProcessId.ToString(System.Globalization.CultureInfo.InvariantCulture)],
                    ServerLocator.WorkingDirectoryFor(options.ServerExe));
                _startedAt = time.GetUtcNow();
                Set(new ServerView(ServerState.Starting, Ours: true));
            }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException or InvalidOperationException)
            {
                Set(new ServerView(ServerState.Stopped, Problem: $"Can't start the server: {ex.Message}"));
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Stops the server this tray started: asks it through the admin API, ends it if it does not stop.</summary>
    public async Task StopAsync(CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (_child is null)
            {
                return;
            }

            var port = View.Port;
            Set(View with { State = ServerState.Stopping, Problem = null });
            var asked = port is int p && await api.StopAsync(p, cancellationToken);
            if (!asked || !await _child.WaitForExitAsync(StopTimeout))
            {
                _child.Kill();
                await _child.WaitForExitAsync(TimeSpan.FromSeconds(5));
            }

            _child.Dispose();
            _child = null;
            Set(new ServerView(ServerState.Stopped));
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task RestartAsync(CancellationToken cancellationToken = default)
    {
        if (!CanStop)
        {
            return;
        }

        await StopAsync(cancellationToken);
        await StartAsync(cancellationToken);
    }

    public void Dispose()
    {
        _child?.Dispose();
        _gate.Dispose();
    }

    private async Task RefreshCoreAsync(CancellationToken cancellationToken)
    {
        var problem = View.Problem;
        if (_child is { HasExited: true })
        {
            problem = _child.ExitCode == ServerExitCodes.PortUnavailable
                ? $"The server's ports are used by another program, or Windows keeps them. Choose other ports in {options.SettingsFile} (\"Server\": {{ \"Port\": 5277, \"SecurePort\": 5278 }}) and start it again."
                : $"The server stopped (exit code {_child.ExitCode}). Its log tells why.";
            _child.Dispose();
            _child = null;
        }

        var running = RunningServer.Read(options.RunningFile);
        if (running is not null && processes.IsAlive(running))
        {
            var ours = _child?.Id == running.ProcessId;
            var status = running.Port is int port ? await api.GetStatusAsync(port, cancellationToken) : null;
            Set(status is null
                ? new ServerView(ServerState.Running, ours, running.Port, running.Version,
                    Problem: running.Port is int p ? $"Not answering at http://localhost:{p}." : "It reports no port.")
                : new ServerView(ServerState.Running, ours, running.Port, status.Version, status.Devices));
            return;
        }

        if (_child is not null)
        {
            if (time.GetUtcNow() - _startedAt <= StartTimeout)
            {
                Set(new ServerView(ServerState.Starting, Ours: true));
                return;
            }

            _child.Kill();
            _child.Dispose();
            _child = null;
            problem = $"The server did not start within {StartTimeout.TotalSeconds:0} s. Its log tells why.";
        }

        Set(new ServerView(ServerState.Stopped, Problem: problem));
    }

    private void Set(ServerView view)
    {
        if (view == View)
        {
            return;
        }

        View = view;
        Changed?.Invoke(view);
    }
}
