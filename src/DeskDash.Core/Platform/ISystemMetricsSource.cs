namespace DeskDash.Core.Platform;

/// <summary>
/// Reads CPU, memory, GPU and temperature values from the operating system.
/// </summary>
public interface ISystemMetricsSource
{
    /// <summary>
    /// Reads the current values. Safe to call from several threads, but each call touches the hardware,
    /// so the server polls it from one place and serves the cached result.
    /// </summary>
    SystemMetrics Read();
}
