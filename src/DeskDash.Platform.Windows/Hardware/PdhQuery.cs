using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// Windows performance counters read through pdh.dll, without administrator rights. Used instead of .NET's
/// PerformanceCounter, which reads every counter of the category each time and keeps about 7 MB for it.
/// <para>
/// The counters of one query are collected together. A rate (bytes per second, percent of time) is the one since the
/// previous <see cref="Collect"/>; opening the query does the first.
/// </para>
/// </summary>
internal sealed partial class PdhQuery : IDisposable
{
    private const uint PdhFmtDouble = 0x00000200;
    private const uint PdhFmtNoCap100 = 0x00008000;
    private const uint PdhMoreData = 0x800007D2;
    private const uint PdhCstatusValidData = 0;
    private const uint PdhCstatusNewData = 1;

    private readonly Lock _gate = new();
    private readonly nint[] _counters;
    private nint _query;
    private nint _buffer;
    private uint _capacity;

    private PdhQuery(nint query, nint[] counters)
    {
        _query = query;
        _counters = counters;
    }

    /// <summary>
    /// Opens the counters, by their English paths (they work on every Windows language), e.g.
    /// "\Processor(_Total)\% Processor Time". Null when one of them is not available (counters turned off, old Windows).
    /// </summary>
    public static PdhQuery? TryOpen(params ReadOnlySpan<string> paths)
    {
        if (PdhOpenQuery(null, 0, out var handle) != 0)
        {
            return null;
        }

        var counters = new nint[paths.Length];
        for (var i = 0; i < paths.Length; i++)
        {
            if (PdhAddEnglishCounter(handle, paths[i], 0, out counters[i]) != 0)
            {
                PdhCloseQuery(handle);
                return null;
            }
        }

        var query = new PdhQuery(handle, counters);
        query.HasData = query.Collect();
        return query;
    }

    /// <summary>Whether the counters had anything when opened: not, for example, those of a drive that is not there.</summary>
    public bool HasData { get; private set; }

    /// <summary>Takes the next sample of every counter; false when there is none.</summary>
    public bool Collect()
    {
        lock (_gate)
        {
            return _query != 0 && PdhCollectQueryData(_query) == 0;
        }
    }

    /// <summary>The value of a counter with one instance, in the order given to <see cref="TryOpen"/>; null without one.</summary>
    public double? Value(int counter)
    {
        lock (_gate)
        {
            return _query != 0 &&
                   PdhGetFormattedCounterValue(_counters[counter], PdhFmtDouble | PdhFmtNoCap100, 0, out var value) == 0 &&
                   value.CStatus is PdhCstatusValidData or PdhCstatusNewData &&
                   double.IsFinite(value.DoubleValue)
                ? value.DoubleValue
                : null;
        }
    }

    /// <summary>The value of every instance of a counter with a wildcard, "\GPU Engine(*)\...".</summary>
    public List<KeyValuePair<string, double>> Instances(int counter)
    {
        lock (_gate)
        {
            if (_query == 0)
            {
                return [];
            }

            uint status;
            uint itemCount;
            while (true)
            {
                var size = _capacity;
                status = PdhGetFormattedCounterArray(_counters[counter], PdhFmtDouble | PdhFmtNoCap100, ref size, out itemCount, _buffer);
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
                // Also when there are no instances at all, e.g. no process uses any GPU.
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
    }

    public void Dispose()
    {
        lock (_gate)
        {
            if (_query != 0)
            {
                PdhCloseQuery(_query);
                _query = 0;
            }

            Marshal.FreeHGlobal(_buffer);
            _buffer = 0;
            _capacity = 0;
        }
    }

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

    [LibraryImport("pdh.dll")]
    private static partial uint PdhGetFormattedCounterValue(nint counter, uint format, nint type, out FormattedValue value);

    [LibraryImport("pdh.dll", EntryPoint = "PdhGetFormattedCounterArrayW")]
    private static partial uint PdhGetFormattedCounterArray(nint counter, uint format, ref uint bufferSize, out uint itemCount, nint itemBuffer);

    [LibraryImport("pdh.dll")]
    private static partial uint PdhCloseQuery(nint query);
}
