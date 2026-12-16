namespace DeskDash.Core.Platform;

/// <summary>Sends one ping (ICMP echo) and waits for the answer; no administrator rights needed.</summary>
public interface IPingSource
{
    /// <summary>
    /// The round trip in milliseconds, or null when no answer came within <paramref name="timeout"/> (lost, the host
    /// unknown, no network). May throw when the system can't send at all; the caller counts that as lost.
    /// </summary>
    double? Send(string host, TimeSpan timeout);
}
