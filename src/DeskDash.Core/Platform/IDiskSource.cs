namespace DeskDash.Core.Platform;

/// <summary>
/// The computer's drives: how full they are, and how busy. Read without admin rights; the server polls the space now and
/// then (<see cref="Providers.DiskSpaceProvider"/>) and the activity every second (<see cref="Providers.DiskActivityProvider"/>).
/// </summary>
public interface IDiskSource
{
    /// <summary>The fixed and removable drives that are ready now; no network drives or CDs.</summary>
    IReadOnlyList<DiskSpaceReading> Drives();

    /// <summary>A drive's activity now, by its letter ("C"); null when it can't be read (no counters, drive gone).</summary>
    DiskActivityReading? Activity(string letter);
}

/// <summary>A drive and its space.</summary>
/// <param name="Letter">One uppercase letter, e.g. "C".</param>
/// <param name="Label">The volume's name, e.g. "Windows"; "" when it has none.</param>
public sealed record DiskSpaceReading(string Letter, string Label, long TotalBytes, long FreeBytes);

/// <summary>How busy a drive is.</summary>
/// <param name="ActivePercent">The share of time it was busy, 0–100, as Task Manager's "Active time".</param>
public sealed record DiskActivityReading(double ReadBytesPerSecond, double WriteBytesPerSecond, double ActivePercent);
