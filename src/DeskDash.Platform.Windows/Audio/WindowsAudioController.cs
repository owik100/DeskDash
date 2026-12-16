using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;
using NAudio.CoreAudioApi;

namespace DeskDash.Platform.Windows.Audio;

/// <summary>
/// Audio output control through Windows Core Audio (NAudio) and the undocumented IPolicyConfig
/// interface for switching the default device (<see cref="CoreAudioEndpoints"/>).
/// </summary>
public sealed class WindowsAudioController : IAudioController, IDisposable
{
    private readonly CoreAudioEndpoints _outputs;

    public WindowsAudioController(ILogger<WindowsAudioController> logger)
    {
        _outputs = new CoreAudioEndpoints(
            DataFlow.Render,
            new EndpointWords("Audio output", "Audio device not found", "No default audio output device", "Not an active output device"),
            logger);
    }

    public IReadOnlyList<AudioDevice> GetOutputDevices() => _outputs.GetDevices();

    public AudioDevice? GetDefaultOutputDevice() => _outputs.GetDefaultDevice();

    public AudioVolume? GetVolume() => _outputs.GetVolume();

    public void SetVolume(int level) => _outputs.SetVolume(level);

    public void SetMute(bool muted) => _outputs.SetMute(muted);

    public void SetDefaultOutputDevice(string deviceId) => _outputs.SetDefaultDevice(deviceId);

    public void Dispose() => _outputs.Dispose();
}
