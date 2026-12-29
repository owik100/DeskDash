namespace DeskDash.Core.Platform;

/// <summary>Why OBS can't be read or controlled now.</summary>
public enum ObsProblem
{
    NotRunning,

    /// <summary>It runs, but nothing answers: its WebSocket server is off, or on another port.</summary>
    ServerOff,
    NeedsPassword,
    WrongPassword,

    /// <summary>The user ended the connection in OBS; it is not made again until they ask for it.</summary>
    Ended,

    /// <summary>Something answers on the port, but not as OBS 28 or newer does.</summary>
    NotObs,
}

/// <summary>The stream or the recording.</summary>
/// <param name="Seconds">How long it has run, without pauses; 0 when it doesn't.</param>
/// <param name="Halted">A recording that is paused, or a stream that is connecting again.</param>
public sealed record ObsOutput(bool Active, int Seconds, bool Halted);

/// <summary>A source with sound: a microphone, the sound of the desktop, a video.</summary>
/// <param name="Microphone">It takes sound in, rather than playing some.</param>
public sealed record ObsSound(string Name, bool Muted, bool Microphone);

/// <param name="Scene">The scene on air; null when OBS gives none.</param>
/// <param name="Scenes">Every scene, in the order OBS lists them.</param>
/// <param name="Sounds">Every source with sound: microphones, then the sound of the desktop, then the rest by name.</param>
public sealed record ObsStatus(ObsOutput Stream, ObsOutput Record, string? Scene, IReadOnlyList<string> Scenes, IReadOnlyList<ObsSound> Sounds);

/// <summary>OBS can't be reached, for a reason the user can do something about.</summary>
public sealed class ObsException(ObsProblem problem) : PlatformException(TextOf(problem))
{
    public ObsProblem Problem { get; } = problem;

    private static string TextOf(ObsProblem problem) => problem switch
    {
        ObsProblem.NotRunning => "OBS isn't running on the PC",
        ObsProblem.ServerOff => "OBS doesn't answer: in OBS, open Tools → WebSocket Server Settings, turn on the server and check the port",
        ObsProblem.NeedsPassword => "OBS asks for its password: enter it in DeskDash on the PC, under Settings → Data sources",
        ObsProblem.WrongPassword => "OBS refused the password: enter it again in DeskDash on the PC, under Settings → Data sources",
        ObsProblem.Ended => "OBS ended the connection: connect again in DeskDash on the PC, under Settings → Data sources",
        _ => "What answers on this port isn't OBS 28 or newer",
    };
}

/// <summary>OBS Studio on this computer. Each call throws <see cref="ObsException"/> when it can't be reached.</summary>
public interface IObsController
{
    Task<ObsStatus> GetStatusAsync(CancellationToken cancellationToken);

    /// <summary>Starts or stops the stream; nothing happens when it is so already.</summary>
    Task SetStreamingAsync(bool on, CancellationToken cancellationToken);

    /// <summary>Starts or stops the recording; nothing happens when it is so already.</summary>
    Task SetRecordingAsync(bool on, CancellationToken cancellationToken);

    /// <summary>Pauses the recording or goes on with it; nothing happens when it is so already.</summary>
    /// <exception cref="PlatformException">Nothing is recorded.</exception>
    Task SetRecordingPausedAsync(bool paused, CancellationToken cancellationToken);

    /// <summary>Mutes a source with sound, or lets it be heard again.</summary>
    /// <exception cref="PlatformException">There is no such source.</exception>
    Task SetMutedAsync(string sound, bool muted, CancellationToken cancellationToken);

    /// <summary>Puts a scene on air.</summary>
    /// <exception cref="PlatformException">There is no such scene.</exception>
    Task SetSceneAsync(string scene, CancellationToken cancellationToken);
}
