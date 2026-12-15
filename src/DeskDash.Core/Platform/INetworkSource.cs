namespace DeskDash.Core.Platform;

/// <summary>
/// Lists the computer's network adapters with their byte counters since they started. The speed is worked out from two
/// readings (<see cref="Providers.NetworkProvider"/>), so a source only reads counters: no admin rights, no timing.
/// </summary>
public interface INetworkSource
{
    /// <summary>The adapters now, without loopback and filter drivers. Each call reads the OS again.</summary>
    IReadOnlyList<NetworkAdapterReading> Read();
}

/// <summary>One network adapter and its counters.</summary>
/// <param name="Id">Stays the same across restarts (the interface GUID on Windows): what the settings keep.</param>
/// <param name="Name">As the OS shows it, e.g. "Wi-Fi" or "Ethernet 2".</param>
/// <param name="Description">The device, e.g. "Intel(R) Wi-Fi 6 AX201 160MHz".</param>
/// <param name="IsHardware">A physical card, not a virtual one (Hyper-V, WSL, a VPN or another tunnel).</param>
/// <param name="IsConnected">Up and passing traffic.</param>
/// <param name="BytesReceived">Received since the adapter started; can go back to 0 (driver restart).</param>
/// <param name="BytesSent">Sent since the adapter started; can go back to 0.</param>
public sealed record NetworkAdapterReading(
    string Id,
    string Name,
    string Description,
    bool IsHardware,
    bool IsConnected,
    ulong BytesReceived,
    ulong BytesSent);
