using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// GPU usage from the Windows performance counters "\GPU Engine(*)\Utilization Percentage", the numbers
/// Task Manager shows. They exist for every GPU with a WDDM 2 driver, whatever the vendor, and need no
/// administrator rights.
/// <para>
/// There is one counter per process and engine (3D, copy, video decode, ...). Like Task Manager, the usage
/// of an adapter is that of its busiest engine, each engine summed over all processes.
/// </para>
/// <para>
/// The same reading serves the video memory in use, "\GPU Adapter Memory(*)\Dedicated Usage" (<see cref="DedicatedMemoryPath"/>):
/// one instance per adapter and physical part, in bytes, Task Manager's "Dedicated GPU memory".
/// </para>
/// <para>
/// The wildcard picks up processes that start using the GPU later (a game started after the server), from
/// the second read after they start: the first one sets their starting point.
/// </para>
/// </summary>
internal sealed partial class GpuEngineCounters : IDisposable
{
    // The English name works on every Windows language.
    private const string CounterPath = @"\GPU Engine(*)\Utilization Percentage";

    /// <summary>The video memory each adapter uses of its own, in bytes.</summary>
    public const string DedicatedMemoryPath = @"\GPU Adapter Memory(*)\Dedicated Usage";

    private const uint PdhFmtDouble = 0x00000200;
    private const uint PdhFmtNoCap100 = 0x00008000;
    private const uint PdhMoreData = 0x800007D2;
    private const uint PdhCstatusValidData = 0;
    private const uint PdhCstatusNewData = 1;

    private nint _query;
    private readonly nint _counter;
    private nint _buffer;
    private uint _capacity;

    private GpuEngineCounters(nint query, nint counter)
    {
        _query = query;
        _counter = counter;
    }

    /// <summary>
    /// Opens the counters (the engines' usage, or those of <paramref name="counterPath"/>), or returns null when they are
    /// not available (counters turned off, old Windows).
    /// </summary>
    public static GpuEngineCounters? TryOpen(string counterPath = CounterPath)
    {
        if (PdhOpenQuery(null, 0, out var query) != 0)
        {
            return null;
        }

        if (PdhAddEnglishCounter(query, counterPath, 0, out var counter) != 0)
        {
            PdhCloseQuery(query);
            return null;
        }

        // Usage is a rate between two collections; the first one only sets the starting point.
        PdhCollectQueryData(query);
        return new GpuEngineCounters(query, counter);
    }

    /// <summary>
    /// Usage per adapter LUID in percent (0-100) since the previous call. An adapter no process uses has no
    /// counters and is missing from the result: its usage is 0. Null when the counters could not be read.
    /// </summary>
    public Dictionary<long, double>? Read() => ReadInstances() is { } samples ? BusiestEnginePerAdapter(samples) : null;

    /// <summary>For counters opened on <see cref="DedicatedMemoryPath"/>: the bytes in use per adapter LUID; null when they could not be read.</summary>
    public Dictionary<long, double>? ReadDedicatedMemory() => ReadInstances() is { } samples ? DedicatedMemoryPerAdapter(samples) : null;

    /// <summary>The value of every counter instance (one per process and engine) since the previous call.</summary>
    internal List<KeyValuePair<string, double>>? ReadInstances()
    {
        if (_query == 0 || PdhCollectQueryData(_query) != 0)
        {
            return null;
        }

        uint status;
        uint itemCount;
        while (true)
        {
            var size = _capacity;
            status = PdhGetFormattedCounterArray(_counter, PdhFmtDouble | PdhFmtNoCap100, ref size, out itemCount, _buffer);
            if (status != PdhMoreData)
            {
                break;
            }

            Marshal.FreeHGlobal(_buffer);
            _buffer = Marshal.AllocHGlobal((nint)size);
            _capacity = size;
        }

        var samples = new List<KeyValuePair<string, double>>((int)itemCount);
        if (status != 0)
        {
            // Also when no process uses any GPU: then there are no instances at all.
            return samples;
        }

        var itemSize = Marshal.SizeOf<FormattedItem>();
        for (var i = 0; i < itemCount; i++)
        {
            var item = Marshal.PtrToStructure<FormattedItem>(_buffer + (i * itemSize));
            if (item.Value.CStatus is PdhCstatusValidData or PdhCstatusNewData && Marshal.PtrToStringUni(item.Name) is { } name)
            {
                samples.Add(new(name, item.Value.DoubleValue));
            }
        }

        return samples;
    }

    public void Dispose()
    {
        if (_query != 0)
        {
            PdhCloseQuery(_query);
            _query = 0;
        }

        Marshal.FreeHGlobal(_buffer);
        _buffer = 0;
    }

    /// <summary>
    /// From instance values ("pid_1234_luid_0x00000000_0x00012F7E_phys_0_eng_0_engtype_3D" → 12.5) to usage
    /// per adapter: each engine summed over processes (at most 100), then the busiest engine.
    /// </summary>
    public static Dictionary<long, double> BusiestEnginePerAdapter(IEnumerable<KeyValuePair<string, double>> samples)
    {
        var engines = new Dictionary<(long Luid, string Engine), double>();
        foreach (var (instance, value) in samples)
        {
            if (!double.IsFinite(value) || InstancePattern().Match(instance) is not { Success: true } match)
            {
                continue;
            }

            var key = (Luid(match), match.Groups["engine"].Value);
            engines[key] = engines.GetValueOrDefault(key) + Math.Max(0, value);
        }

        var adapters = new Dictionary<long, double>();
        foreach (var ((luid, _), value) in engines)
        {
            adapters[luid] = Math.Max(adapters.GetValueOrDefault(luid), Math.Min(100, value));
        }

        return adapters;
    }

    /// <summary>
    /// From memory instances ("luid_0x00000000_0x00012BA3_phys_0" → bytes) to bytes per adapter, its physical parts
    /// summed (linked cards report one each).
    /// </summary>
    public static Dictionary<long, double> DedicatedMemoryPerAdapter(IEnumerable<KeyValuePair<string, double>> samples)
    {
        var adapters = new Dictionary<long, double>();
        foreach (var (instance, value) in samples)
        {
            if (!double.IsFinite(value) || AdapterPattern().Match(instance) is not { Success: true } match)
            {
                continue;
            }

            var luid = Luid(match);
            adapters[luid] = adapters.GetValueOrDefault(luid) + Math.Max(0, value);
        }

        return adapters;
    }

    private static long Luid(Match match) =>
        (long.Parse(match.Groups["high"].ValueSpan, NumberStyles.HexNumber, CultureInfo.InvariantCulture) << 32) |
        long.Parse(match.Groups["low"].ValueSpan, NumberStyles.HexNumber, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^luid_0x(?<high>[0-9a-fA-F]{1,8})_0x(?<low>[0-9a-fA-F]{1,8})_phys_\d+$", RegexOptions.CultureInvariant)]
    private static partial Regex AdapterPattern();

    [GeneratedRegex(@"luid_0x(?<high>[0-9a-fA-F]{1,8})_0x(?<low>[0-9a-fA-F]{1,8})_(?<engine>phys_\d+_eng_\d+)", RegexOptions.CultureInvariant)]
    private static partial Regex InstancePattern();

    // PDH_FMT_COUNTERVALUE_ITEM_W: the name, then PDH_FMT_COUNTERVALUE (status and a union aligned to 8 bytes).
    [StructLayout(LayoutKind.Sequential)]
    private struct FormattedItem
    {
        public nint Name;
        public FormattedValue Value;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FormattedValue
    {
        public uint CStatus;
        public double DoubleValue;
    }

    [LibraryImport("pdh.dll", EntryPoint = "PdhOpenQueryW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial uint PdhOpenQuery(string? dataSource, nint userData, out nint query);

    [LibraryImport("pdh.dll", EntryPoint = "PdhAddEnglishCounterW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial uint PdhAddEnglishCounter(nint query, string fullCounterPath, nint userData, out nint counter);

    [LibraryImport("pdh.dll")]
    private static partial uint PdhCollectQueryData(nint query);

    [LibraryImport("pdh.dll", EntryPoint = "PdhGetFormattedCounterArrayW")]
    private static partial uint PdhGetFormattedCounterArray(nint counter, uint format, ref uint bufferSize, out uint itemCount, nint itemBuffer);

    [LibraryImport("pdh.dll")]
    private static partial uint PdhCloseQuery(nint query);
}
