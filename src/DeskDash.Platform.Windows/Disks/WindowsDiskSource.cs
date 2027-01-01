using System.Collections.Concurrent;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;
using Microsoft.Extensions.Logging;

namespace DeskDash.Platform.Windows.Disks;

/// <summary>
/// The drives from <see cref="DriveInfo"/> (fixed and removable ones that are ready) and their activity from the
/// LogicalDisk performance counters ("C:"), without admin rights. The counters of a drive are made on first use and
/// kept; a drive whose counters can't be made (counters turned off, a drive without them) has no activity, and is not
/// tried again until the server restarts.
/// </summary>
public sealed class WindowsDiskSource : IDiskSource, IDisposable
{
    private readonly ILogger<WindowsDiskSource> _logger;
    private readonly ConcurrentDictionary<string, PdhQuery?> _counters = new(StringComparer.OrdinalIgnoreCase);

    public WindowsDiskSource(ILogger<WindowsDiskSource> logger)
    {
        _logger = logger;
    }

    /// <summary>Task Manager's "Active time" from "% Idle Time": the rest of the time, kept within 0–100 (the counter overshoots).</summary>
    internal static double ActivePercent(double idlePercent) => Math.Clamp(100 - idlePercent, 0, 100);

    public IReadOnlyList<DiskSpaceReading> Drives()
    {
        var drives = new List<DiskSpaceReading>();
        DriveInfo[] all;
        try
        {
            all = DriveInfo.GetDrives();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(ex, "The drives can't be listed; disk data stays empty");
            return drives;
        }

        foreach (var drive in all)
        {
            try
            {
                if (drive.DriveType is not (DriveType.Fixed or DriveType.Removable) || !drive.IsReady)
                {
                    continue;
                }

                var letter = drive.Name[..1].ToUpperInvariant();
                if (!char.IsAsciiLetterUpper(letter[0]) || drives.Any(d => d.Letter == letter))
                {
                    continue; // a folder mount point, or the same volume twice
                }

                drives.Add(new DiskSpaceReading(letter, drive.VolumeLabel.Trim(), drive.TotalSize, drive.TotalFreeSpace));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // Removed or locked between the list and the read: left out this time.
            }
        }

        return drives;
    }

    public DiskActivityReading? Activity(string letter)
    {
        // Made now: a rate needs a second reading, and one taken right after priming is a spike (a whole I/O over
        // microseconds), which would stay in the chart's last minute. Nothing this time; the next second is real.
        var made = false;
        var counters = _counters.GetOrAdd(letter, l =>
        {
            made = true;
            return Create(l);
        });
        if (counters is null || made)
        {
            return null;
        }

        // Nothing when the drive went away; its counters may come back with it.
        return counters.Collect() && counters.Value(0) is { } read && counters.Value(1) is { } write && counters.Value(2) is { } idle
            ? new DiskActivityReading(Math.Max(0, read), Math.Max(0, write), ActivePercent(idle))
            : null;
    }

    public void Dispose()
    {
        foreach (var counters in _counters.Values)
        {
            counters?.Dispose();
        }
    }

    /// <summary>Read, write and idle time of a drive, in this order.</summary>
    private PdhQuery? Create(string letter)
    {
        var instance = letter.ToUpperInvariant() + ":";
        var counters = PdhQuery.TryOpen(
            $@"\LogicalDisk({instance})\Disk Read Bytes/sec",
            $@"\LogicalDisk({instance})\Disk Write Bytes/sec",
            $@"\LogicalDisk({instance})\% Idle Time");
        if (counters is { HasData: true })
        {
            return counters;
        }

        counters?.Dispose();
        _logger.LogWarning("Disk activity of {Drive} can't be read (LogicalDisk performance counters); its read, write and active time stay empty", instance);
        return null;
    }
}
