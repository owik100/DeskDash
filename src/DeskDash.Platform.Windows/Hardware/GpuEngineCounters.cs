using System.Globalization;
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

    private readonly PdhQuery _query;

    private GpuEngineCounters(PdhQuery query)
    {
        _query = query;
    }

    /// <summary>
    /// Opens the counters (the engines' usage, or those of <paramref name="counterPath"/>), or returns null when they are
    /// not available (counters turned off, old Windows).
    /// </summary>
    public static GpuEngineCounters? TryOpen(string counterPath = CounterPath) =>
        PdhQuery.TryOpen(counterPath) is { } query ? new GpuEngineCounters(query) : null;

    /// <summary>
    /// Usage per adapter LUID in percent (0-100) since the previous call. An adapter no process uses has no
    /// counters and is missing from the result: its usage is 0. Null when the counters could not be read.
    /// </summary>
    public Dictionary<long, double>? Read() => ReadInstances() is { } samples ? BusiestEnginePerAdapter(samples) : null;

    /// <summary>For counters opened on <see cref="DedicatedMemoryPath"/>: the bytes in use per adapter LUID; null when they could not be read.</summary>
    public Dictionary<long, double>? ReadDedicatedMemory() => ReadInstances() is { } samples ? DedicatedMemoryPerAdapter(samples) : null;

    /// <summary>The value of every counter instance (one per process and engine) since the previous call.</summary>
    internal List<KeyValuePair<string, double>>? ReadInstances() => _query.Collect() ? _query.Instances(0) : null;

    public void Dispose() => _query.Dispose();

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
}
