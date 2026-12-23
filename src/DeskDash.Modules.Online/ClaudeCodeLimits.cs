using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// The limits of the Claude plan from Claude Code itself: it is started for a moment without a prompt, asked for what
/// its /usage shows, and closed. No model is called, so nothing of the limits is used up. Claude Code asks Anthropic with
/// its own sign-in; DeskDash never sees or reads that sign-in, only the percentages and the times.
/// <para>
/// The question (get_usage of the Agent SDK's protocol) is marked experimental by Anthropic: a later Claude Code may
/// answer differently, which then comes out as <see cref="ClaudeLimitsException"/>.
/// </para>
/// </summary>
public sealed class ClaudeCodeLimits : IClaudeLimitsSource
{
    private const string RequestId = "deskdash";

    /// <summary>It answers within a second or two; longer when the computer or the network is busy.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    /// <summary>For closing by itself once its input ends.</summary>
    private static readonly TimeSpan CloseTimeout = TimeSpan.FromSeconds(3);

    /// <summary>
    /// No prompt, only questions on its input; the session is not saved, and nothing of the user's setup runs (hooks,
    /// MCP servers, plugins, tools).
    /// </summary>
    private static readonly string[] Arguments =
    [
        "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
        "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "",
    ];

    /// <summary>With an API key Claude Code would leave the plan aside, and its limits with it.</summary>
    private static readonly string[] LeftOut = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"];

    public ClaudeLimits Read()
    {
        var program = Locate(
            Environment.GetEnvironmentVariable("PATH"),
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            OperatingSystem.IsWindows(),
            File.Exists);
        // The provider's loop reads on a thread of its own and waits.
        return program is null ? ClaudeLimits.Without(ClaudeProblem.NotInstalled) : AskAsync(program).GetAwaiter().GetResult();
    }

    /// <summary>
    /// Claude Code from PATH, else where its installers put it: a server started before the installation has the old PATH.
    /// </summary>
    public static string? Locate(string? path, string home, string roaming, bool windows, Func<string, bool> exists)
    {
        string[] names = windows ? ["claude.exe", "claude.cmd"] : ["claude"];
        var folders = (path ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(folder => folder.Trim('"'))
            .Where(Path.IsPathFullyQualified)
            .Append(Path.Combine(home, ".local", "bin"));
        if (windows)
        {
            folders = folders.Append(Path.Combine(roaming, "npm"));
        }

        return folders.SelectMany(folder => names.Select(name => Path.Combine(folder, name))).FirstOrDefault(exists);
    }

    /// <summary>One line of Claude Code's output: the limits when it is the answer, null when it is something else.</summary>
    public static ClaudeLimits? ReadLine(string line)
    {
        try
        {
            using var document = JsonDocument.Parse(line);
            if (Text(document.RootElement, "type") != "control_response" ||
                Object(document.RootElement, "response") is not { } answer ||
                Text(answer, "request_id") != RequestId)
            {
                return null;
            }

            if (Text(answer, "subtype") != "success" || Object(answer, "response") is not { } usage)
            {
                throw new ClaudeLimitsException($"Claude Code did not say the limits ({Text(answer, "error") ?? "no reason given"}). An older version may not know the question.");
            }

            if (usage.TryGetProperty("rate_limits_available", out var available) && available.ValueKind == JsonValueKind.False)
            {
                return ClaudeLimits.Without(ClaudeProblem.NoPlan);
            }

            return Object(usage, "rate_limits") is { } limits
                ? new ClaudeLimits(Window(limits, "five_hour"), Window(limits, "seven_day"))
                : throw new ClaudeLimitsException("Claude Code could not get the limits from Anthropic.");
        }
        catch (JsonException)
        {
            return null; // not a message: a notice of the program or of npm
        }
    }

    private static ClaudeWindow? Window(JsonElement limits, string name)
    {
        if (Object(limits, name) is not { } window)
        {
            return null; // the plan has no such limit
        }

        double? used = window.TryGetProperty("utilization", out var percent) && percent.ValueKind == JsonValueKind.Number
            ? Math.Clamp(percent.GetDouble(), 0, 100)
            : null;

        DateTimeOffset? resetsAt = DateTimeOffset.TryParse(Text(window, "resets_at"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : null;
        return new ClaudeWindow(used, resetsAt);
    }

    private static JsonElement? Object(JsonElement parent, string name) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? value : null;

    private static string? Text(JsonElement parent, string name) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static async Task<ClaudeLimits> AskAsync(string program)
    {
        var start = new ProcessStartInfo(program)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
            // Not a project of the user: whatever Claude Code reads from the folder it is started in is not there.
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

        // Updating itself is for when the user runs it.
        start.Environment["DISABLE_AUTOUPDATER"] = "1";

        Process? process;
        try
        {
            process = Process.Start(start);
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException)
        {
            throw new ClaudeLimitsException($"{program} could not be started ({ex.Message}).", ex);
        }

        if (process is null)
        {
            throw new ClaudeLimitsException($"{program} could not be started.");
        }

        using (process)
        {
            using var timeout = new CancellationTokenSource(Timeout);
            // Read so that a full pipe does not hold it up; its words are not needed.
            process.ErrorDataReceived += (_, _) => { };
            process.BeginErrorReadLine();
            try
            {
                await process.StandardInput.WriteLineAsync(
                    $$$"""{"type":"control_request","request_id":"{{{RequestId}}}","request":{"subtype":"get_usage","skip_behaviors":true}}""".AsMemory(), timeout.Token);
                await process.StandardInput.FlushAsync(timeout.Token);
                while (await process.StandardOutput.ReadLineAsync(timeout.Token) is { } line)
                {
                    if (ReadLine(line) is { } limits)
                    {
                        return limits;
                    }
                }

                throw new ClaudeLimitsException("Claude Code closed without an answer.");
            }
            catch (OperationCanceledException)
            {
                throw new ClaudeLimitsException($"Claude Code did not answer within {Timeout.TotalSeconds} s.");
            }
            catch (IOException ex)
            {
                throw new ClaudeLimitsException("Claude Code closed before it was asked.", ex);
            }
            finally
            {
                await CloseAsync(process);
            }
        }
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
}
