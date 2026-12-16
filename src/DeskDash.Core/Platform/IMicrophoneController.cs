namespace DeskDash.Core.Platform;

/// <summary>
/// Reads and controls the microphone (audio input), as <see cref="IAudioController"/> does the output; devices and
/// volume come as <see cref="AudioDevice"/> and <see cref="AudioVolume"/>. Mute and volume are those of the default
/// microphone and, on Windows, of the default for calls when that is another one (Windows keeps them for each device);
/// muted means both are. Apps with a microphone of their own chosen (a call app set to a headset) do not follow the
/// defaults. Expected failures (no microphone, unknown device id) throw
/// <see cref="PlatformException"/>.
/// </summary>
public interface IMicrophoneController
{
    /// <summary>Active input devices.</summary>
    IReadOnlyList<AudioDevice> GetInputDevices();

    /// <summary>The default input device, or null when there is none.</summary>
    AudioDevice? GetDefaultInputDevice();

    /// <summary>Volume (input level) of the default input device, or null when there is none.</summary>
    AudioVolume? GetVolume();

    /// <summary>Sets the volume of the default input device.</summary>
    /// <param name="level">0-100.</param>
    /// <exception cref="ArgumentOutOfRangeException">Level outside 0-100.</exception>
    void SetVolume(int level);

    /// <summary>Mutes or unmutes the default input device.</summary>
    void SetMute(bool muted);

    /// <summary>Makes the device the default input for all roles (multimedia, communications, console).</summary>
    void SetDefaultInputDevice(string deviceId);
}
