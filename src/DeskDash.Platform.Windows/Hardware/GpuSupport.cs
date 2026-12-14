namespace DeskDash.Platform.Windows.Hardware;

/// <summary>What a graphics card can report on this machine: usage (counters or a load sensor) and temperature (a sensor).</summary>
public sealed record GpuSupport(string Name, bool Usage, bool Temperature);
