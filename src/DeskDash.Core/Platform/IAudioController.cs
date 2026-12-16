namespace DeskDash.Core.Platform;

/// <summary>An audio device: an output (speakers, headphones, HDMI...) or a microphone.</summary>
/// <param name="Id">System device id; stable across restarts.</param>
/// <param name="Name">Friendly name, e.g. "Speakers (Realtek Audio)".</param>
/// <param name="IsDefault">Whether it is the current default device (of its kind: output or input).</param>
public sealed record AudioDevice(string Id, string Name, bool IsDefault);

/// <summary>Volume state of the default device (output or microphone).</summary>
/// <param name="Level">Volume, 0-100.</param>
public sealed record AudioVolume(int Level, bool IsMuted, string DeviceId, string DeviceName);

/// <summary>
/// Reads and controls system audio output.
/// Expected failures (no default device, unknown device id) throw <see cref="PlatformException"/>.
/// </summary>
public interface IAudioController
{
    /// <summary>Active output devices.</summary>
    IReadOnlyList<AudioDevice> GetOutputDevices();

    /// <summary>The default output device, or null when there is none.</summary>
    AudioDevice? GetDefaultOutputDevice();

    /// <summary>Volume of the default output device, or null when there is none.</summary>
    AudioVolume? GetVolume();

    /// <summary>Sets the volume of the default output device.</summary>
    /// <param name="level">0-100.</param>
    /// <exception cref="ArgumentOutOfRangeException">Level outside 0-100.</exception>
    void SetVolume(int level);

    /// <summary>Mutes or unmutes the default output device.</summary>
    void SetMute(bool muted);

    /// <summary>Makes the device the default output for all roles (multimedia, communications, console).</summary>
    void SetDefaultOutputDevice(string deviceId);
}
