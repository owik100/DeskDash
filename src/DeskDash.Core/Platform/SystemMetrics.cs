namespace DeskDash.Core.Platform;

/// <summary>
/// One sample of system metrics. A null value means it is not available on this machine right now
/// (no sensor, missing permissions); it is never reported as 0.
/// </summary>
/// <param name="CpuUsage">Total CPU usage, 0-100 %.</param>
/// <param name="CpuTemperature">CPU temperature in °C.</param>
/// <param name="RamUsage">Physical memory in use, 0-100 %.</param>
/// <param name="RamUsedBytes">Physical memory in use, in bytes.</param>
/// <param name="RamTotalBytes">Total physical memory, in bytes.</param>
/// <param name="Gpus">Graphics adapters, in a stable order; the first one is index 0.</param>
/// <param name="CpuPower">Power the CPU package draws, in watts.</param>
/// <param name="CpuFan">Speed of the CPU cooler's fan, in revolutions per minute.</param>
public sealed record SystemMetrics(
    double? CpuUsage,
    double? CpuTemperature,
    double? RamUsage,
    long? RamUsedBytes,
    long? RamTotalBytes,
    IReadOnlyList<GpuMetrics> Gpus,
    double? CpuPower = null,
    double? CpuFan = null);

/// <param name="Index">Zero-based adapter index, used in data keys (gpu.0.usage).</param>
/// <param name="Name">Adapter name, e.g. "NVIDIA GeForce RTX 3070".</param>
/// <param name="Usage">Usage of the busiest engine (3D, video, copy, ...), 0-100 %, as Task Manager shows it.</param>
/// <param name="Temperature">Core temperature in °C.</param>
/// <param name="HasUsage">Whether the card reports its usage at all (a counter or sensor for it exists).</param>
/// <param name="HasTemperature">Whether the card has a temperature sensor that can be read (most Intel graphics don't).</param>
/// <param name="MemoryUsedBytes">Its own video memory in use (Task Manager's "Dedicated GPU memory"), in bytes.</param>
/// <param name="MemoryTotalBytes">Its own video memory, in bytes.</param>
/// <param name="HasMemory">Whether it has memory of its own that can be read (an integrated GPU uses the computer's).</param>
/// <param name="NoMemoryReason">
/// Without memory: why, after the card's name ("does not report its video memory: ..."); null for the usual reason,
/// an integrated GPU.
/// </param>
/// <param name="PowerWatts">Power the card draws, in watts.</param>
/// <param name="HasPower">Whether the card reports its power draw (many cheaper cards don't measure it).</param>
/// <param name="FanRpm">Speed of its fastest fan, in revolutions per minute; 0 while the fans stop on a cool card.</param>
/// <param name="HasFanRpm">Whether the card reports its fan speed.</param>
/// <param name="FanPercent">How fast its fan is set to run, 0-100 % (0 while it stops).</param>
/// <param name="HasFanPercent">Whether the card reports that setting.</param>
public sealed record GpuMetrics(
    int Index,
    string Name,
    double? Usage,
    double? Temperature,
    bool HasUsage = true,
    bool HasTemperature = true,
    long? MemoryUsedBytes = null,
    long? MemoryTotalBytes = null,
    bool HasMemory = false,
    string? NoMemoryReason = null,
    double? PowerWatts = null,
    bool HasPower = false,
    double? FanRpm = null,
    bool HasFanRpm = false,
    double? FanPercent = null,
    bool HasFanPercent = false);
