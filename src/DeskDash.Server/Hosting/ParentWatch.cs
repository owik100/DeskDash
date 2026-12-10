using System.Diagnostics;

namespace DeskDash.Server.Hosting;

/// <summary>
/// Stops the server when the program that started it ends (--ParentProcessId, given by the tray): a tray that was
/// killed, crashed or stopped in the debugger leaves no server behind. The stop is the usual one, so running.json is
/// removed and the log written.
/// </summary>
public sealed class ParentWatch(int parentId, IHostApplicationLifetime lifetime, ILogger<ParentWatch> logger) : BackgroundService
{
    public const string Setting = "ParentProcessId";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        Process? parent;
        try
        {
            parent = Process.GetProcessById(parentId);
        }
        catch (ArgumentException)
        {
            parent = null;
        }

        using (parent)
        {
            if (parent is not null)
            {
                try
                {
                    await parent.WaitForExitAsync(stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
        }

        logger.LogInformation("The program that started this server (process {Id}) has closed: stopping", parentId);
        lifetime.StopApplication();
    }
}
