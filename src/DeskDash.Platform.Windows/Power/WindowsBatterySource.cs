using System.Runtime.InteropServices;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows.Power;

/// <summary>The battery from GetSystemPowerStatus: cheap, no admin rights.</summary>
public sealed partial class WindowsBatterySource : IBatterySource
{
    private const byte NoSystemBattery = 128;
    private const byte Unknown = 255;

    public BatteryReading? Read() =>
        GetSystemPowerStatus(out var status)
            ? FromStatus(status.ACLineStatus, status.BatteryFlag, status.BatteryLifePercent, status.BatteryLifeTime)
            : null;

    /// <summary>
    /// The reading from SYSTEM_POWER_STATUS: none when the flag says there is no system battery, or when nothing at all
    /// is known (some desktops and virtual machines); 255 (and -1 for the time) means unknown.
    /// </summary>
    public static BatteryReading? FromStatus(byte acLine, byte flag, byte percent, int lifeSeconds)
    {
        if (flag != Unknown && (flag & NoSystemBattery) != 0)
        {
            return null;
        }

        if (flag == Unknown && percent == Unknown && acLine == Unknown)
        {
            return null;
        }

        return new BatteryReading(
            percent == Unknown ? null : percent,
            acLine switch { 0 => false, 1 => true, _ => null },
            lifeSeconds < 0 ? null : TimeSpan.FromSeconds(lifeSeconds));
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SystemPowerStatus
    {
        public byte ACLineStatus;
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetSystemPowerStatus(out SystemPowerStatus status);
}
