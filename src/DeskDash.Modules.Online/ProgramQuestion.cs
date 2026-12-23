using System.Diagnostics;
using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>What a line of the program leads to: the limits, or the next lines to send.</summary>
public sealed record ProgramReply(PlanLimits? Limits, string? Send = null);

/// <summary>
/// Asks a program on this computer for the limits of the user's plan: starts it for a moment without a window, talks to it
/// in lines of JSON (or, without a <see cref="FirstLine"/>, reads all it writes until it ends), and closes it. The program asks its service with its own sign-in, which DeskDash never reads.
/// </summary>
internal sealed class ProgramQuestion
{
    /// <summary>It answers within a second or two; longer when the computer or the network is busy.</summary>
    public TimeSpan Timeout { get; init; } = TimeSpan.FromSeconds(15);

    /// <summary>For closing by itself once its input ends.</summary>
    private static readonly TimeSpan CloseTimeout = TimeSpan.FromSeconds(3);

    /// <summary>Its name, for the log.</summary>
    public required string Program { get; init; }

    public required string[] Arguments { get; init; }

    /// <summary>Environment variables it does not get.</summary>
    public string[] LeftOut { get; init; } = [];

    /// <summary>Environment variables it gets on top.</summary>
    public (string Name, string Value)[] Settings { get; init; } = [];

    /// <summary>What it is asked; null when its arguments say it all and it ends by itself.</summary>
    public string? FirstLine { get; init; }

    /// <summary>One line of its output; null when it is something else than an answer.</summary>
    public Func<string, ProgramReply?> Read { get; init; } = _ => null;

    /// <summary>Without a <see cref="FirstLine"/>: all of its output and all of its errors.</summary>
    public Func<string, string, PlanLimits>? ReadAll { get; init; }

    /// <param name="path">The whole path of the program, null when it is not installed.</param>
    public PlanLimits Ask(string? path) =>
        // The provider's loop reads on a thread of its own and waits.
        path is null ? PlanLimits.Without(PlanProblem.NotInstalled) : AskAsync(path).GetAwaiter().GetResult();

    private async Task<PlanLimits> AskAsync(string path)
    {
        using var process = Start(path);
        using var timeout = new CancellationTokenSource(Timeout);
        // Stopping it also ends a read that waits for its words.
        await using var stop = timeout.Token.Register(() => Stop(process));
        // Read all the time, so that a full pipe does not hold it up.
        var errors = process.StandardError.ReadToEndAsync(CancellationToken.None);
        try
        {
            if (FirstLine is null)
            {
                process.StandardInput.Close();
                var output = await process.StandardOutput.ReadToEndAsync(timeout.Token);
                var said = await errors;
                timeout.Token.ThrowIfCancellationRequested();
                return ReadAll!(output, said);
            }

            await SendAsync(process, FirstLine, timeout.Token);
            while (await process.StandardOutput.ReadLineAsync(timeout.Token) is { } line)
            {
                var reply = Read(line);
                if (reply?.Limits is { } limits)
                {
                    return limits;
                }

                if (reply?.Send is { } next)
                {
                    await SendAsync(process, next, timeout.Token);
                }
            }

            timeout.Token.ThrowIfCancellationRequested();
            throw new PlanLimitsException($"{Program} closed without an answer.");
        }
        catch (Exception ex) when (ex is OperationCanceledException || (ex is IOException && timeout.IsCancellationRequested))
        {
            throw new PlanLimitsException($"{Program} did not answer within {Timeout.TotalSeconds} s.");
        }
        catch (IOException ex)
        {
            throw new PlanLimitsException($"{Program} closed before it was asked.", ex);
        }
        finally
        {
            await CloseAsync(process);
            // Its end ends this reading too; a failure of it matters to nobody.
            _ = errors.ContinueWith(static read => _ = read.Exception, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        }
    }

    private Process Start(string path)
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
        foreach (var argument in Arguments)
        {
            start.ArgumentList.Add(argument);
        }

        foreach (var name in LeftOut)
        {
            start.Environment.Remove(name);
        }

        foreach (var (name, value) in Settings)
        {
            start.Environment[name] = value;
        }

        try
        {
            return Process.Start(start) ?? throw new PlanLimitsException($"{path} could not be started.");
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException)
        {
            throw new PlanLimitsException($"{path} could not be started ({ex.Message}).", ex);
        }
    }

    private static async Task SendAsync(Process process, string lines, CancellationToken cancel)
    {
        await process.StandardInput.WriteAsync($"{lines}\n".AsMemory(), cancel);
        await process.StandardInput.FlushAsync(cancel);
    }

    /// <summary>The end of its input ends it; if not, it is stopped, only the one started here.</summary>
    private static async Task CloseAsync(Process process)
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

    private static void Stop(Process process)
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
