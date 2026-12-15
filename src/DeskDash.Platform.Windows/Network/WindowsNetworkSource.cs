using System.Runtime.InteropServices;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows.Network;

/// <summary>
/// The network adapters and their byte counters from GetIfTable2 (IP Helper), without admin rights. One call gives the
/// 64-bit counters and what tells a physical card from a virtual one: the HardwareInterface flag. Filter drivers (the
/// same card again, e.g. "Wi-Fi-WFP Native MAC Layer LightWeight Filter") and loopback are left out.
/// </summary>
public sealed partial class WindowsNetworkSource : INetworkSource
{
    private const byte HardwareInterfaceFlag = 1;
    private const byte FilterInterfaceFlag = 2;
    private const uint SoftwareLoopback = 24; // IF_TYPE_SOFTWARE_LOOPBACK
    private const uint Tunnel = 131; // IF_TYPE_TUNNEL
    private const uint OperStatusUp = 1; // IfOperStatusUp

    /// <summary>The size of MIB_IF_ROW2 as declared here; Windows has 1352 bytes (tested).</summary>
    internal static unsafe int RowSize => sizeof(MibIfRow2);

    /// <summary>Whether a row is listed, and if so whether it is a physical card and whether it is up.</summary>
    internal static (bool Listed, bool Hardware, bool Connected) Classify(byte flags, uint type, uint operStatus)
    {
        if ((flags & FilterInterfaceFlag) != 0 || type == SoftwareLoopback)
        {
            return (false, false, false);
        }

        return (true, (flags & HardwareInterfaceFlag) != 0 && type != Tunnel, operStatus == OperStatusUp);
    }

    public unsafe IReadOnlyList<NetworkAdapterReading> Read()
    {
        var error = GetIfTable2(out var table);
        if (error != 0)
        {
            throw new PlatformException($"Could not read the network adapters (GetIfTable2 error {error}).");
        }

        try
        {
            var count = *(uint*)table;
            // MIB_IF_TABLE2: NumEntries, then the rows, aligned to 8 bytes (they hold 64-bit counters).
            var rows = (MibIfRow2*)((byte*)table + 8);
            var adapters = new List<NetworkAdapterReading>((int)count);
            var seen = new HashSet<Guid>();
            for (var i = 0; i < count; i++)
            {
                var row = &rows[i];
                var kind = Classify(row->Flags, row->Type, row->OperStatus);
                if (!kind.Listed || !seen.Add(row->InterfaceGuid))
                {
                    continue;
                }

                var description = new string(row->Description).Trim();
                var alias = new string(row->Alias).Trim();
                adapters.Add(new NetworkAdapterReading(
                    row->InterfaceGuid.ToString("D"),
                    alias.Length > 0 ? alias : description,
                    description,
                    kind.Hardware,
                    kind.Connected,
                    row->InOctets,
                    row->OutOctets));
            }

            return adapters;
        }
        finally
        {
            FreeMibTable(table);
        }
    }

    [LibraryImport("iphlpapi.dll")]
    private static partial uint GetIfTable2(out nint table);

    [LibraryImport("iphlpapi.dll")]
    private static partial void FreeMibTable(nint memory);

    /// <summary>MIB_IF_ROW2 (netioapi.h), field by field; the byte of status flags is <see cref="Flags"/>.</summary>
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private unsafe struct MibIfRow2
    {
        public ulong InterfaceLuid;
        public uint InterfaceIndex;
        public Guid InterfaceGuid;
        public fixed char Alias[257];
        public fixed char Description[257];
        public uint PhysicalAddressLength;
        public fixed byte PhysicalAddress[32];
        public fixed byte PermanentPhysicalAddress[32];
        public uint Mtu;
        public uint Type;
        public uint TunnelType;
        public uint MediaType;
        public uint PhysicalMediumType;
        public uint AccessType;
        public uint DirectionType;
        public byte Flags; // InterfaceAndOperStatusFlags: HardwareInterface, FilterInterface, ConnectorPresent, ...
        public uint OperStatus;
        public uint AdminStatus;
        public uint MediaConnectState;
        public Guid NetworkGuid;
        public uint ConnectionType;
        public ulong TransmitLinkSpeed;
        public ulong ReceiveLinkSpeed;
        public ulong InOctets;
        public ulong InUcastPkts;
        public ulong InNUcastPkts;
        public ulong InDiscards;
        public ulong InErrors;
        public ulong InUnknownProtos;
        public ulong InUcastOctets;
        public ulong InMulticastOctets;
        public ulong InBroadcastOctets;
        public ulong OutOctets;
        public ulong OutUcastPkts;
        public ulong OutNUcastPkts;
        public ulong OutDiscards;
        public ulong OutErrors;
        public ulong OutUcastOctets;
        public ulong OutMulticastOctets;
        public ulong OutBroadcastOctets;
        public ulong OutQLen;
    }
}
