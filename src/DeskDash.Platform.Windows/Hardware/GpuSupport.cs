namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// What a graphics card can report on this machine: usage (counters or a load sensor), temperature (a sensor) and its
/// video memory (counters, for a card with memory of its own), its power draw and its fan (sensors).
/// </summary>
public sealed record GpuSupport(string Name, bool Usage, bool Temperature, bool Memory = false, bool Power = false, bool Fan = false);
