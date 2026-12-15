using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>The drives a disk provider publishes: found once, when the server starts, as the graphics cards are.</summary>
internal static class DiskKeys
{
    /// <summary>"disk.c" for drive C: data keys are lowercase.</summary>
    /// <summary>
    /// The drives to publish, listed when the server starts; none when they can't be listed, so a failing drive list
    /// costs the disk data, not the server.
    /// </summary>
    public static IReadOnlyList<DiskSpaceReading> DrivesAtStart(IDiskSource source)
    {
        try
        {
            return source.Drives();
        }
        catch (Exception)
        {
            return [];
        }
    }

    public static string Prefix(string letter) => "disk." + letter.ToLowerInvariant();

    /// <summary>"C: (Windows)", or "C:" for a drive without a label: how the descriptions name it.</summary>
    public static string Name(DiskSpaceReading drive) =>
        string.IsNullOrWhiteSpace(drive.Label) ? $"{drive.Letter}:" : $"{drive.Letter}: ({drive.Label.Trim()})";
}

/// <summary>
/// disk.&lt;letter&gt;.usage, .used, .free, .total and .name, every 30 seconds: space changes slowly, and reading it more
/// often only wakes the drives. A drive gone since the start (a USB stick pulled out) has empty values; one plugged in
/// later is not published until the server restarts.
/// </summary>
public sealed class DiskSpaceProvider : IDataProvider
{
    private readonly IDiskSource _source;
    private readonly IReadOnlyList<string> _letters;

    public DiskSpaceProvider(IDiskSource source)
    {
        _source = source;
        var drives = DiskKeys.DrivesAtStart(source);
        _letters = drives.Select(d => d.Letter).ToList();
        Keys = drives.SelectMany(drive =>
        {
            var p = DiskKeys.Prefix(drive.Letter);
            var name = DiskKeys.Name(drive);
            return new DataKeyInfo[]
            {
                new($"{p}.usage", DataValueType.Number, $"Space in use on {name}", "%", 0, Feature: PlatformFeature.Disks),
                new($"{p}.used", DataValueType.Number, $"Space in use on {name}", "B", 0, Feature: PlatformFeature.Disks, MaxKey: $"{p}.total"),
                new($"{p}.free", DataValueType.Number, $"Free space on {name}", "B", 0, Feature: PlatformFeature.Disks),
                new($"{p}.total", DataValueType.Number, $"Size of {name}", "B", 0, Feature: PlatformFeature.Disks, Constant: true),
                new($"{p}.name", DataValueType.String, $"Name of drive {drive.Letter}: its label, or the letter when it has none", Feature: PlatformFeature.Disks),
            };
        }).ToList();
    }

    public string Name => "disk-space";

    public IReadOnlyList<DataKeyInfo> Keys { get; }

    public TimeSpan Interval => TimeSpan.FromSeconds(30);

    public void Collect(IDataStore store)
    {
        var now = _source.Drives().ToDictionary(d => d.Letter, StringComparer.OrdinalIgnoreCase);
        var values = new Dictionary<string, JsonNode?>();
        foreach (var letter in _letters)
        {
            var p = DiskKeys.Prefix(letter);
            var drive = now.GetValueOrDefault(letter);
            var used = drive is null ? (long?)null : drive.TotalBytes - drive.FreeBytes;
            values[$"{p}.usage"] = drive is { TotalBytes: > 0 } ? Math.Round(used!.Value * 100.0 / drive.TotalBytes, 1) : null;
            values[$"{p}.used"] = used;
            values[$"{p}.free"] = drive?.FreeBytes;
            values[$"{p}.total"] = drive?.TotalBytes;
            // Its label, else its letter: a drive without a label (C: often has none) still shows a name.
            values[$"{p}.name"] = drive is null ? null : string.IsNullOrWhiteSpace(drive.Label) ? $"{drive.Letter}:" : drive.Label.Trim();
        }

        store.Publish(values);
    }
}

/// <summary>
/// disk.&lt;letter&gt;.read and .write (bytes per second) and .active (percent of time busy), every second, for the drives
/// found at startup. A drive whose activity can't be read has empty values; the others are not held up.
/// </summary>
public sealed class DiskActivityProvider : IDataProvider
{
    private readonly IDiskSource _source;
    private readonly IReadOnlyList<string> _letters;

    public DiskActivityProvider(IDiskSource source)
    {
        _source = source;
        var drives = DiskKeys.DrivesAtStart(source);
        _letters = drives.Select(d => d.Letter).ToList();
        Keys = drives.SelectMany(drive =>
        {
            var p = DiskKeys.Prefix(drive.Letter);
            var name = DiskKeys.Name(drive);
            return new DataKeyInfo[]
            {
                new($"{p}.read", DataValueType.Number, $"Read speed of {name}", "B/s", 0, Feature: PlatformFeature.Disks),
                new($"{p}.write", DataValueType.Number, $"Write speed of {name}", "B/s", 0, Feature: PlatformFeature.Disks),
                new($"{p}.active", DataValueType.Number, $"Active time of {name}: how much of the time it is busy, as in Task Manager", "%", 0, Feature: PlatformFeature.Disks),
            };
        }).ToList();
    }

    public string Name => "disk-activity";

    public IReadOnlyList<DataKeyInfo> Keys { get; }

    public TimeSpan Interval => TimeSpan.FromSeconds(1);

    public void Collect(IDataStore store)
    {
        var values = new Dictionary<string, JsonNode?>();
        foreach (var letter in _letters)
        {
            var p = DiskKeys.Prefix(letter);
            var activity = _source.Activity(letter);
            values[$"{p}.read"] = activity?.ReadBytesPerSecond;
            values[$"{p}.write"] = activity?.WriteBytesPerSecond;
            values[$"{p}.active"] = activity?.ActivePercent;
        }

        store.Publish(values);
    }
}
