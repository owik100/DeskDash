using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>A graphics adapter as Windows (DXGI) reports it.</summary>
/// <param name="Name">"NVIDIA GeForce RTX 4060", "Intel(R) UHD Graphics 770".</param>
/// <param name="VendorId">PCI vendor: 0x10DE NVIDIA, 0x1002 AMD, 0x8086 Intel, 0x5143 Qualcomm, ...</param>
/// <param name="Luid">Identifies the adapter until the next restart; the GPU performance counters use it.</param>
/// <param name="DedicatedMemory">Video memory of its own, in bytes (an integrated GPU has little or none).</param>
/// <param name="Flags">DXGI_ADAPTER_FLAG: 1 remote (Remote Desktop), 2 software (Microsoft Basic Render Driver).</param>
/// <param name="KernelType">
/// D3DKMT_ADAPTERTYPE bits from the graphics kernel, or null when it couldn't be asked: 1 render supported,
/// 4 software device, 64 indirect display device (virtual screens such as Parsec or a USB display,
/// which DXGI lists under the name of the GPU that draws for them).
/// </param>
internal readonly record struct GpuAdapter(
    string Name, uint VendorId, uint DeviceId, long Luid, ulong DedicatedMemory, uint Flags = 0, uint? KernelType = null)
{
    public const uint VendorNvidia = 0x10DE;
    public const uint VendorAmd = 0x1002;
    public const uint VendorIntel = 0x8086;

    /// <summary>
    /// Whether it has video memory of its own, as a graphics card does: an integrated GPU reports a small slice of the
    /// computer's memory (0–512 MB), whose "100 % in use" would say nothing. A 1 GB card reports a little less than
    /// 1024 MB, so the line is lower.
    /// </summary>
    public bool HasOwnMemory => DedicatedMemory >= OwnMemoryFrom;

    internal const ulong OwnMemoryFrom = 768UL * 1024 * 1024;

    /// <summary>A GPU that renders: not Remote Desktop, not software, not a virtual screen.</summary>
    public bool IsGpu =>
        (Flags & (DxgiFlagRemote | DxgiFlagSoftware)) == 0 &&
        (KernelType is not { } type || ((type & KernelRenderSupported) != 0 && (type & (KernelSoftwareDevice | KernelIndirectDisplay)) == 0));

    internal const uint DxgiFlagRemote = 1;
    internal const uint DxgiFlagSoftware = 2;
    internal const uint KernelRenderSupported = 1;
    internal const uint KernelSoftwareDevice = 4;
    internal const uint KernelIndirectDisplay = 64;
}

/// <summary>An adapter LibreHardwareMonitor found, reduced to what matching needs.</summary>
internal readonly record struct LhmGpu(string Name, uint VendorId);

/// <summary>
/// The graphics adapters of any vendor, from DXGI, in a stable order, matched to the ones LibreHardwareMonitor
/// knows (NVIDIA, AMD, Intel) for their temperature.
/// </summary>
internal static partial class GpuAdapters
{
    private const int KmtQueryAdapterType = 15; // KMTQAITYPE_ADAPTERTYPE

    /// <summary>
    /// Why a GPU has no video memory keys, after its name; null when it has them. <paramref name="adapter"/> is null for a
    /// card only LibreHardwareMonitor found.
    /// </summary>
    public static string? NoMemoryReason(GpuAdapter? adapter, bool countersOpen) =>
        adapter is not { } a ? "does not report its video memory: Windows did not list it among its graphics adapters"
        : !a.HasOwnMemory ? Core.Providers.SystemMetricsProvider.NoOwnMemory
        : !countersOpen ? "does not report its video memory: the Windows memory counters are off"
        : null;

    /// <summary>The adapters Windows reports, in DXGI order. Empty when DXGI is not available.</summary>
    public static List<GpuAdapter> Enumerate()
    {
        var adapters = new List<GpuAdapter>();
        if (CreateDXGIFactory1(typeof(IDXGIFactory1).GUID, out var factory) < 0)
        {
            return adapters;
        }

        try
        {
            for (uint i = 0; factory.EnumAdapters1(i, out var adapter) >= 0; i++)
            {
                try
                {
                    if (adapter.GetDesc1(out var desc) >= 0)
                    {
                        adapters.Add(new GpuAdapter(
                            desc.Description.Trim(),
                            desc.VendorId,
                            desc.DeviceId,
                            ((long)desc.AdapterLuidHighPart << 32) | desc.AdapterLuidLowPart,
                            (ulong)desc.DedicatedVideoMemory,
                            desc.Flags,
                            KernelAdapterType(desc.AdapterLuidLowPart, desc.AdapterLuidHighPart)));
                    }
                }
                finally
                {
                    Marshal.ReleaseComObject(adapter);
                }
            }
        }
        finally
        {
            Marshal.ReleaseComObject(factory);
        }

        return adapters;
    }

    /// <summary>
    /// GPUs only (<see cref="GpuAdapter.IsGpu"/>, each once), the most dedicated memory first (a graphics card
    /// before an integrated GPU), then by name. The order doesn't depend on which adapter drives the main
    /// screen, so gpu.0 stays the same card after a restart or after moving the monitor cable.
    /// </summary>
    public static List<GpuAdapter> Order(IEnumerable<GpuAdapter> adapters) =>
        adapters
            .Where(a => a.IsGpu)
            .DistinctBy(a => a.Luid)
            .Select((adapter, position) => (adapter, position))
            .OrderByDescending(x => x.adapter.DedicatedMemory)
            .ThenBy(x => x.adapter.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(x => x.position)
            .Select(x => x.adapter)
            .ToList();

    /// <summary>
    /// Whether LibreHardwareMonitor should load Intel's compute driver (tens of MB): for an Intel graphics card, whose
    /// temperature, power and fan come from it, and when Windows listed no GPU, so there is nothing to tell from. Not for
    /// an integrated GPU, whose usage comes from Windows.
    /// </summary>
    public static bool NeedIntelDriver(IReadOnlyCollection<GpuAdapter> adapters) =>
        adapters.Count == 0 || adapters.Any(a => a.VendorId == GpuAdapter.VendorIntel && a.HasOwnMemory);

    /// <summary>
    /// For each adapter, the index of the LibreHardwareMonitor GPU that is the same card, or null.
    /// Same vendor and name first; then, per vendor, a single adapter left is paired with a single GPU left
    /// (names can differ slightly between the driver and LibreHardwareMonitor).
    /// </summary>
    public static int?[] Match(IReadOnlyList<GpuAdapter> adapters, IReadOnlyList<LhmGpu> lhm)
    {
        var result = new int?[adapters.Count];
        var used = new bool[lhm.Count];

        for (var a = 0; a < adapters.Count; a++)
        {
            for (var g = 0; g < lhm.Count; g++)
            {
                if (!used[g] && lhm[g].VendorId == adapters[a].VendorId &&
                    string.Equals(lhm[g].Name.Trim(), adapters[a].Name, StringComparison.OrdinalIgnoreCase))
                {
                    result[a] = g;
                    used[g] = true;
                    break;
                }
            }
        }

        foreach (var vendor in adapters.Select(a => a.VendorId).Distinct())
        {
            var adaptersLeft = Enumerable.Range(0, adapters.Count).Where(a => result[a] is null && adapters[a].VendorId == vendor).ToList();
            var lhmLeft = Enumerable.Range(0, lhm.Count).Where(g => !used[g] && lhm[g].VendorId == vendor).ToList();
            if (adaptersLeft.Count == 1 && lhmLeft.Count == 1)
            {
                result[adaptersLeft[0]] = lhmLeft[0];
                used[lhmLeft[0]] = true;
            }
        }

        return result;
    }

    /// <summary>D3DKMT_ADAPTERTYPE of the adapter, or null when the graphics kernel can't be asked.</summary>
    private static uint? KernelAdapterType(uint luidLow, int luidHigh)
    {
        try
        {
            var open = new OpenAdapterFromLuid { LuidLowPart = luidLow, LuidHighPart = luidHigh };
            if (D3DKMTOpenAdapterFromLuid(ref open) != 0)
            {
                return null;
            }

            try
            {
                uint type = 0;
                unsafe
                {
                    var query = new QueryAdapterInfo
                    {
                        Adapter = open.Adapter,
                        Type = KmtQueryAdapterType,
                        PrivateDriverData = (nint)(&type),
                        PrivateDriverDataSize = sizeof(uint),
                    };
                    return D3DKMTQueryAdapterInfo(ref query) == 0 ? type : null;
                }
            }
            finally
            {
                var close = new CloseAdapter { Adapter = open.Adapter };
                D3DKMTCloseAdapter(ref close);
            }
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException)
        {
            return null;
        }
    }

    [LibraryImport("gdi32.dll")]
    private static partial int D3DKMTOpenAdapterFromLuid(ref OpenAdapterFromLuid open);

    [LibraryImport("gdi32.dll")]
    private static partial int D3DKMTQueryAdapterInfo(ref QueryAdapterInfo query);

    [LibraryImport("gdi32.dll")]
    private static partial int D3DKMTCloseAdapter(ref CloseAdapter close);

    [StructLayout(LayoutKind.Sequential)]
    private struct OpenAdapterFromLuid
    {
        public uint LuidLowPart;
        public int LuidHighPart;
        public uint Adapter;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct QueryAdapterInfo
    {
        public uint Adapter;
        public int Type;
        public nint PrivateDriverData;
        public uint PrivateDriverDataSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CloseAdapter
    {
        public uint Adapter;
    }

#pragma warning disable SYSLIB1054 // COM interfaces need the built-in marshaller, not LibraryImport.
    [DllImport("dxgi.dll", ExactSpelling = true)]
    private static extern int CreateDXGIFactory1(in Guid riid, [MarshalAs(UnmanagedType.Interface)] out IDXGIFactory1 factory);
#pragma warning restore SYSLIB1054

    // Only the methods we call have signatures; the others keep their vtable slot.
    [ComImport, Guid("770aae78-f26f-4dba-a829-253c83d1b387"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDXGIFactory1
    {
        void SetPrivateData();
        void SetPrivateDataInterface();
        void GetPrivateData();
        void GetParent();
        void EnumAdapters();
        void MakeWindowAssociation();
        void GetWindowAssociation();
        void CreateSwapChain();
        void CreateSoftwareAdapter();

        [PreserveSig]
        int EnumAdapters1(uint index, out IDXGIAdapter1 adapter);
    }

    [ComImport, Guid("29038f61-3839-4626-91fd-086879011a05"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDXGIAdapter1
    {
        void SetPrivateData();
        void SetPrivateDataInterface();
        void GetPrivateData();
        void GetParent();
        void EnumOutputs();
        void GetDesc();
        void CheckInterfaceSupport();

        [PreserveSig]
        int GetDesc1(out DxgiAdapterDesc1 desc);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DxgiAdapterDesc1
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string Description;
        public uint VendorId;
        public uint DeviceId;
        public uint SubSysId;
        public uint Revision;
        public nuint DedicatedVideoMemory;
        public nuint DedicatedSystemMemory;
        public nuint SharedSystemMemory;
        public uint AdapterLuidLowPart;
        public int AdapterLuidHighPart;
        public uint Flags;
    }
}
