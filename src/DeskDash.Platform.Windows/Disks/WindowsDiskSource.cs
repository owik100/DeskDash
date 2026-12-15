using System.Collections.Concurrent;
using System.Diagnostics;
using DeskDash.Core.Platform;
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
    private readonly ConcurrentDictionary<string, Counters?> _counters = new(StringComparer.OrdinalIgnoreCase);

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

        try
        {
            return new DiskActivityReading(
                Math.Max(0, counters.Read.NextValue()),
                Math.Max(0, counters.Write.NextValue()),
                ActivePercent(counters.Idle.NextValue()));
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return null; // the drive went away; its counters may come back with it
        }
    }

    public void Dispose()
    {
        foreach (var counters in _counters.Values)
        {
            counters?.Dispose();
        }
    }

    private Counters? Create(string letter)
    {
        var instance = letter.ToUpperInvariant() + ":";
        try
        {
            var counters = new Counters(
                new PerformanceCounter("LogicalDisk", "Disk Read Bytes/sec", instance, readOnly: true),
                new PerformanceCounter("LogicalDisk", "Disk Write Bytes/sec", instance, readOnly: true),
                new PerformanceCounter("LogicalDisk", "% Idle Time", instance, readOnly: true));
            // A rate needs two readings: the first call always returns 0.
            counters.Read.NextValue();
            counters.Write.NextValue();
            counters.Idle.NextValue();
            return counters;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Disk activity of {Drive} can't be read (LogicalDisk performance counters); its read, write and active time stay empty", instance);
            return null;
        }
    }

    private sealed record Counters(PerformanceCounter Read, PerformanceCounter Write, PerformanceCounter Idle) : IDisposable
    {
        public void Dispose()
        {
            Read.Dispose();
            Write.Dispose();
            Idle.Dispose();
        }
    }
}
