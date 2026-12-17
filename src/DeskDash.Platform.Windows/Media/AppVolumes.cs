using System.Diagnostics;
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;

namespace DeskDash.Platform.Windows.Media;

/// <summary>
/// The own volume of an app, as Windows' volume mixer shows it: the volume of its audio sessions (<see cref="AppAudio"/>
/// tells which are its) on the output devices in use. An app with several (a browser) is set on all, and reads as the
/// loudest. No administrator rights. Read by the provider loop and set from request threads: one at a time.
/// </summary>
internal sealed class AppVolumes : IDisposable
{
    private readonly MMDeviceEnumerator _enumerator = new();
    private readonly Lock _gate = new();

    /// <summary>Program names by process id: looking one up goes through all processes, so each is looked up once.</summary>
    private readonly Dictionary<uint, string> _programs = [];

    /// <summary>The app's volume 0–100, or null when it has no audio session now.</summary>
    public int? Get(string appId)
    {
        float? loudest = null;
        Visit(appId, volume => loudest = Math.Max(loudest ?? 0, volume.Volume));
        return loudest is { } level ? (int)Math.Round(level * 100) : null;
    }

    /// <summary>Sets the app's volume on all its audio sessions; false when it has none now.</summary>
    public bool Set(string appId, int level)
    {
        var any = false;
        Visit(appId, volume =>
        {
            volume.Volume = level / 100f;
            any = true;
        });
        return any;
    }

    public void Dispose() => _enumerator.Dispose();

    private void Visit(string appId, Action<SimpleAudioVolume> action)
    {
        lock (_gate)
        {
            VisitLocked(appId, action);
        }
    }

    private void VisitLocked(string appId, Action<SimpleAudioVolume> action)
    {
        var seen = new HashSet<uint>();
        foreach (var device in _enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            using (device)
            {
                try
                {
                    var manager = device.AudioSessionManager;
                    manager.RefreshSessions();
                    var sessions = manager.Sessions;
                    for (var i = 0; i < sessions.Count; i++)
                    {
                        using var session = sessions[i];
                        if (session.IsSystemSoundsSession || session.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateExpired)
                        {
                            continue;
                        }

                        var pid = session.GetProcessID;
                        seen.Add(pid);
                        if (Program(pid) is { } program && AppAudio.Matches(appId, program, session.GetSessionInstanceIdentifier ?? ""))
                        {
                            action(session.SimpleAudioVolume);
                        }
                    }
                }
                catch (COMException)
                {
                    // A device can go away while it is read (unplugged headphones): its sessions are left out.
                }
            }
        }

        foreach (var gone in _programs.Keys.Where(pid => !seen.Contains(pid)).ToList())
        {
            _programs.Remove(gone);
        }
    }

    private string? Program(uint pid)
    {
        if (_programs.TryGetValue(pid, out var name))
        {
            return name;
        }

        try
        {
            using var process = Process.GetProcessById((int)pid);
            name = process.ProcessName;
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException)
        {
            // The process has ended.
            return null;
        }

        _programs[pid] = name;
        return name;
    }
}
