namespace DeskDash.Core.Platform;

/// <summary>The computer's battery (a laptop's, or a UPS Windows counts as one); read without admin rights.</summary>
public interface IBatterySource
{
    /// <summary>The battery now; null when the computer has none.</summary>
    BatteryReading? Read();
}

/// <summary>A battery's state; each part null when the system doesn't know it.</summary>
/// <param name="Level">Charge, 0–100.</param>
/// <param name="Plugged">Whether the computer runs on mains power (plugged in).</param>
/// <param name="Remaining">The system's estimate of the time left on battery.</param>
public sealed record BatteryReading(double? Level, bool? Plugged, TimeSpan? Remaining);
