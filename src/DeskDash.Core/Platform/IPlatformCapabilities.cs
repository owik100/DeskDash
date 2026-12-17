namespace DeskDash.Core.Platform;

/// <summary>Platform features whose availability depends on the OS, hardware or permissions.</summary>
public enum PlatformFeature
{
    CpuUsage,
    CpuTemperature,
    RamUsage,
    GpuUsage,
    GpuTemperature,
    AudioVolume,
    AudioOutputSwitch,
    Network,
    Disks,
    GpuMemory,
    GpuPower,
    GpuFan,
    CpuPower,
    CpuFan,
    Battery,
    Microphone,
    Media,
}

public enum CapabilityState
{
    /// <summary>Works on this machine.</summary>
    Available,

    /// <summary>Possible here, but needs a step from the user (permissions, an extension).</summary>
    NeedsSetup,

    /// <summary>Not possible on this platform.</summary>
    Unsupported,
}

/// <param name="Reason">For NeedsSetup and Unsupported: what is missing, shown to the user.</param>
/// <param name="Steps">For NeedsSetup: what the user does to make it work, one step each, shown as a list (the panel's
/// Settings and editor show the same ones).</param>
public sealed record CapabilityStatus(CapabilityState State, string? Reason = null, IReadOnlyList<string>? Steps = null)
{
    public static CapabilityStatus Available { get; } = new(CapabilityState.Available);
    public static CapabilityStatus NeedsSetup(string reason, IReadOnlyList<string>? steps = null) => new(CapabilityState.NeedsSetup, reason, steps);
    public static CapabilityStatus Unsupported(string reason) => new(CapabilityState.Unsupported, reason);
}

/// <summary>
/// Tells what works on this machine. The catalog uses it to mark data keys and actions as
/// available, needsSetup or unsupported.
/// </summary>
public interface IPlatformCapabilities
{
    /// <summary>Platform id: "windows", "linux" or "macos".</summary>
    string Platform { get; }

    /// <summary>Whether the server runs with administrator (root) rights.</summary>
    bool IsElevated { get; }

    CapabilityStatus GetStatus(PlatformFeature feature);
}
