using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;

namespace DeskDash.Modules.Obs;

/// <summary>
/// OBS through its WebSocket server on this computer. Connects when first asked and stays connected while asked; after
/// <see cref="Idle"/> without a question it lets go. A failed connection is not tried again at once: every
/// <see cref="Retry"/>, and every <see cref="PasswordRetry"/> after a refused password, since OBS may show each try to the
/// user. New settings are tried at once.
/// </summary>
public sealed class ObsConnection : IObsController, IDisposable
{
    public static readonly TimeSpan Retry = TimeSpan.FromSeconds(3);
    public static readonly TimeSpan PasswordRetry = TimeSpan.FromSeconds(30);

    // RequestStatus codes of obs-websocket.
    private const int NotReady = 207;
    private const int AlreadyRunning = 500;
    private const int NotRunning = 501;
    private const int NotFound = 600;

    private readonly ObsAccessStore _store;
    private readonly Func<bool> _isRunning;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly ITimer _idleTimer;

    // Under the gate.
    private ObsSession? _session;
    private ObsAccess? _access;
    private ObsProblem? _problem;
    private DateTimeOffset _retryAt;

    private volatile ObsStatus? _last;

    /// <param name="isRunning">Whether the OBS program runs, to tell "not running" from "its server is off".</param>
    public ObsConnection(ObsAccessStore store, Func<bool> isRunning, TimeProvider time, ILogger<ObsConnection> logger)
    {
        _store = store;
        _isRunning = isRunning;
        _time = time;
        _logger = logger;
        _idleTimer = time.CreateTimer(_ => _ = LetGoAsync(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    public TimeSpan Idle { get; init; } = TimeSpan.FromSeconds(15);

    public async Task<ObsStatus> GetStatusAsync(CancellationToken cancellationToken)
    {
        var session = await SessionAsync(cancellationToken);
        if (session.IsChangingScenes && _last is { } before)
        {
            return before;
        }

        try
        {
            var stream = AskAsync(session, "GetStreamStatus", null, cancellationToken);
            var record = AskAsync(session, "GetRecordStatus", null, cancellationToken);
            var scenes = AskAsync(session, "GetSceneList", null, cancellationToken);
            await Task.WhenAll(stream, record, scenes);
            return _last = new ObsStatus(
                Output(await stream, "outputReconnecting"),
                Output(await record, "outputPaused"),
                Text(await scenes, "currentProgramSceneName"),
                Scenes(await scenes));
        }
        catch (ObsRefusal ex) when (ex.Code == NotReady && _last is not null)
        {
            return _last;
        }
    }

    public Task SetStreamingAsync(bool on, CancellationToken cancellationToken) =>
        DoAsync(on ? "StartStream" : "StopStream", null, on ? AlreadyRunning : NotRunning, cancellationToken);

    public Task SetRecordingAsync(bool on, CancellationToken cancellationToken) =>
        DoAsync(on ? "StartRecord" : "StopRecord", null, on ? AlreadyRunning : NotRunning, cancellationToken);

    public async Task SetSceneAsync(string scene, CancellationToken cancellationToken)
    {
        try
        {
            await DoAsync("SetCurrentProgramScene", new JsonObject { ["sceneName"] = scene }, null, cancellationToken);
        }
        catch (ObsRefusal ex) when (ex.Code == NotFound)
        {
            throw new PlatformException($"There is no scene {scene} in OBS any more", ex);
        }
    }

    public void Dispose()
    {
        _idleTimer.Dispose();
        _session?.Dispose();
    }

    /// <param name="fine">The refusal that means it is so already.</param>
    private async Task DoAsync(string request, JsonObject? data, int? fine, CancellationToken cancellationToken)
    {
        var session = await SessionAsync(cancellationToken);
        // Asked while it swaps its scenes, OBS may crash.
        if (session.IsChangingScenes)
        {
            throw new PlatformException("OBS is changing its scenes; try again in a moment");
        }

        try
        {
            await AskAsync(session, request, data, cancellationToken);
        }
        catch (ObsRefusal ex) when (ex.Code == fine)
        {
        }
    }

    private static async Task<JsonElement> AskAsync(ObsSession session, string request, JsonObject? data, CancellationToken cancellationToken) =>
        await session.AskAsync(request, data, cancellationToken);

    private async Task<ObsSession> SessionAsync(CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            _idleTimer.Change(Idle, Timeout.InfiniteTimeSpan);
            var access = _store.Current;
            if (!ReferenceEquals(access, _access))
            {
                await CloseAsync();
                _access = access;
                _problem = null;
            }
            else if (_session is { IsOpen: true } open)
            {
                return open;
            }
            else if (_session is { } ended)
            {
                await CloseAsync();
                Remember(ended.EndedByUser ? ObsProblem.Ended : ObsProblem.NotRunning);
            }

            if (_problem is { } problem && _time.GetUtcNow() < _retryAt && (problem != ObsProblem.Ended || _isRunning()))
            {
                throw new ObsException(problem);
            }

            try
            {
                _session = await ObsSession.OpenAsync(access, _isRunning, _time, cancellationToken);
                _problem = null;
                _logger.LogInformation("Connected to OBS on {Access}", access);
                return _session;
            }
            catch (ObsException ex)
            {
                Remember(ex.Problem);
                throw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private void Remember(ObsProblem problem)
    {
        if (_problem != problem)
        {
            _logger.LogInformation("Not connected to OBS: {Problem}", problem);
        }

        _problem = problem;
        _last = null;
        _retryAt = problem switch
        {
            ObsProblem.Ended => DateTimeOffset.MaxValue,
            ObsProblem.WrongPassword => _time.GetUtcNow() + PasswordRetry,
            _ => _time.GetUtcNow() + Retry,
        };
    }

    private async Task LetGoAsync()
    {
        try
        {
            await _gate.WaitAsync();
            try
            {
                await CloseAsync();
            }
            finally
            {
                _gate.Release();
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Closing the connection to OBS failed");
        }
    }

    private async Task CloseAsync()
    {
        _last = null;
        if (_session is { } session)
        {
            _session = null;
            await session.CloseAsync();
        }
    }

    private static ObsOutput Output(JsonElement answer, string halted)
    {
        var active = Flag(answer, "outputActive");
        var milliseconds = active && answer.TryGetProperty("outputDuration", out var time) && time.TryGetDouble(out var value) ? value : 0;
        return new ObsOutput(active, (int)Math.Clamp(milliseconds / 1000, 0, int.MaxValue), active && Flag(answer, halted));
    }

    /// <summary>The scenes top to bottom as in OBS, which numbers them from the bottom.</summary>
    private static List<string> Scenes(JsonElement answer) =>
        answer.TryGetProperty("scenes", out var scenes) && scenes.ValueKind == JsonValueKind.Array
            ? [.. scenes.EnumerateArray()
                .Select(s => (Name: Text(s, "sceneName"), Index: s.TryGetProperty("sceneIndex", out var i) && i.TryGetInt32(out var index) ? index : 0))
                .Where(s => s.Name is not null)
                .OrderByDescending(s => s.Index)
                .Select(s => s.Name!)]
            : [];

    private static bool Flag(JsonElement answer, string name) => answer.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private static string? Text(JsonElement answer, string name) =>
        answer.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
