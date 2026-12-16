namespace DeskDash.Platform.Windows.Hardware;

/// <summary>A motherboard fan from the LibreHardwareMonitor app: its SensorId, its name there and its speed (null: no reading).</summary>
public sealed record LhmFan(string Id, string Name, double? Rpm);

/// <summary>
/// Which motherboard fan is the CPU's. Many boards name their fans only "Fan #1" … "Fan #6", and the first is often but
/// not always the CPU cooler's: so it is never guessed. The one the user chose (by its SensorId), or automatically
/// only a fan the app names "CPU …".
/// </summary>
public static class CpuFanChoice
{
    /// <param name="chosenId">The chosen fan's SensorId (LibreHardwareMonitor:CpuFan); "" for automatic.</param>
    /// <returns>The CPU's fan, or null when none is chosen, the chosen one is not reported, or none is named "CPU".</returns>
    public static LhmFan? Pick(IReadOnlyList<LhmFan> fans, string chosenId) =>
        chosenId.Length > 0
            ? fans.FirstOrDefault(f => f.Id == chosenId)
            : fans.FirstOrDefault(f => f.Name.Contains("CPU", StringComparison.OrdinalIgnoreCase));
}

/// <summary>Where the CPU fan stands, for its capability.</summary>
public enum CpuFanState
{
    /// <summary>No answer from the app within MaxAge (not running, turned off, another program on the port).</summary>
    NoAnswer,

    /// <summary>The app answers but lists no motherboard fans.</summary>
    NoFans,

    /// <summary>Fans are listed, but none is chosen and none is named "CPU".</summary>
    NotChosen,

    /// <summary>A fan was chosen, but the app doesn't list it any more (an update renamed it, a BIOS change).</summary>
    ChosenMissing,

    /// <summary>The CPU's fan is known.</summary>
    Chosen,
}
