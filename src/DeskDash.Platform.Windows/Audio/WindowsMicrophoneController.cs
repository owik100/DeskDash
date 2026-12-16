using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;
using NAudio.CoreAudioApi;

namespace DeskDash.Platform.Windows.Audio;

/// <summary>
/// The microphone (audio input) through Windows Core Audio, as <see cref="WindowsAudioController"/> the output; its
/// mute and volume cover the default for calls too (<see cref="CoreAudioEndpoints"/>).
/// </summary>
public sealed class WindowsMicrophoneController : IMicrophoneController, IDisposable
{
    private readonly CoreAudioEndpoints _inputs;

    public WindowsMicrophoneController(ILogger<WindowsMicrophoneController> logger)
    {
        _inputs = new CoreAudioEndpoints(
            DataFlow.Capture,
            new EndpointWords("Microphone", "Microphone not found", "No microphone", "Not an active microphone"),
            logger,
            withCalls: true);
    }

    public IReadOnlyList<AudioDevice> GetInputDevices() => _inputs.GetDevices();

    public AudioDevice? GetDefaultInputDevice() => _inputs.GetDefaultDevice();

    public AudioVolume? GetVolume() => _inputs.GetVolume();

    public void SetVolume(int level) => _inputs.SetVolume(level);

    public void SetMute(bool muted) => _inputs.SetMute(muted);

    public void SetDefaultInputDevice(string deviceId) => _inputs.SetDefaultDevice(deviceId);

    public void Dispose() => _inputs.Dispose();
}
