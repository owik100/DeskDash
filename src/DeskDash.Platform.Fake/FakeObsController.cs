using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>An OBS in memory, recording since the start: starts, stops and changes scenes as asked, and records nothing.</summary>
public sealed class FakeObsController : IObsController
{
    private static readonly string[] SceneNames = ["Starting soon", "Game", "Camera", "Be right back"];

    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private long? _streaming;
    private long? _recording;
    private string _scene = SceneNames[1];
    private bool _paused;
    private ObsSound[] _sounds = [new("Mic/Aux", false, true), new("Desktop Audio", false, false), new("Music", true, false)];

    public FakeObsController(TimeProvider time)
    {
        _time = time;
        _recording = time.GetTimestamp();
    }

    /// <summary>When set, OBS can't be reached for this reason.</summary>
    public ObsProblem? Problem { get; set; }

    public Task<ObsStatus> GetStatusAsync(CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            ThrowProblem();
            return Task.FromResult(new ObsStatus(Output(_streaming), Output(_recording) with { Halted = _recording is not null && _paused }, _scene, SceneNames, _sounds));
        }
    }

    public Task SetStreamingAsync(bool on, CancellationToken cancellationToken) => Do(() => _streaming = on ? _streaming ?? _time.GetTimestamp() : null);

    public Task SetRecordingAsync(bool on, CancellationToken cancellationToken) => Do(() =>
    {
        _recording = on ? _recording ?? _time.GetTimestamp() : null;
        _paused &= on;
    });

    public Task SetRecordingPausedAsync(bool paused, CancellationToken cancellationToken) =>
        Do(() => _paused = _recording is null ? throw new PlatformException("OBS isn't recording") : paused);

    public Task SetMutedAsync(string sound, bool muted, CancellationToken cancellationToken) => Do(() => _sounds = _sounds.Any(s => s.Name == sound)
        ? [.. _sounds.Select(s => s.Name == sound ? s with { Muted = muted } : s)]
        : throw new PlatformException($"There is no {sound} in OBS any more"));

    public Task SetSceneAsync(string scene, CancellationToken cancellationToken) => Do(() =>
        _scene = SceneNames.Contains(scene) ? scene : throw new PlatformException($"There is no scene {scene} in OBS any more"));

    private Task Do(Action change)
    {
        lock (_gate)
        {
            ThrowProblem();
            change();
            return Task.CompletedTask;
        }
    }

    private ObsOutput Output(long? since) => since is { } start ? new ObsOutput(true, (int)_time.GetElapsedTime(start).TotalSeconds, false) : new ObsOutput(false, 0, false);

    private void ThrowProblem()
    {
        if (Problem is { } problem)
        {
            throw new ObsException(problem);
        }
    }
}
