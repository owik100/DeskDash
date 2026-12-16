using LibreHardwareMonitor.Hardware;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>A sensor value read from LibreHardwareMonitor, reduced to what the selection rules need.</summary>
internal readonly record struct SensorReading(string Name, double Value);

/// <summary>Which of a card's power and fan readings it reports (decided once, at startup).</summary>
internal readonly record struct GpuSensorSupport(bool Power, bool FanRpm, bool FanPercent);

/// <summary>
/// Rules for picking one value out of the many sensors LibreHardwareMonitor reports.
/// Sensor names differ between vendors and versions, so the rules go from the most specific name
/// to any sensor of the right type.
/// </summary>
internal static class SensorSelection
{
    /// <summary>
    /// CPU temperature: "Package" (Intel "CPU Package") > "Core Average" > average of per-core sensors
    /// ("CPU Core #1", AMD "Core (Tctl/Tdie)"; "Core Max" excluded) > first temperature sensor.
    /// </summary>
    public static double? CpuTemperature(IReadOnlyList<SensorReading> temperatures)
    {
        var package = temperatures.FirstOrDefault(s => Contains(s, "Package"));
        if (package != default)
        {
            return package.Value;
        }

        var average = temperatures.FirstOrDefault(s => Contains(s, "Core Average"));
        if (average != default)
        {
            return average.Value;
        }

        var cores = temperatures.Where(s => Contains(s, "Core") && !Contains(s, "Max")).ToList();
        if (cores.Count > 0)
        {
            return cores.Average(s => s.Value);
        }

        return temperatures.Count > 0 ? temperatures[0].Value : null;
    }

    /// <summary>
    /// GPU load: "D3D 3D" (what Task Manager shows) > "GPU Core" > any "3D" > any "Core" > first load sensor.
    /// </summary>
    public static double? GpuUsage(IReadOnlyList<SensorReading> loads)
    {
        SensorReading? sensor =
            Find(loads, s => Equals(s, "D3D 3D")) ??
            Find(loads, s => Equals(s, "GPU Core")) ??
            Find(loads, s => Contains(s, "3D")) ??
            Find(loads, s => Contains(s, "Core")) ??
            (loads.Count > 0 ? loads[0] : null);

        return sensor?.Value;
    }

    /// <summary>GPU temperature: "GPU Core" > first temperature sensor (not "Hot Spot", which runs hotter).</summary>
    public static double? GpuTemperature(IReadOnlyList<SensorReading> temperatures)
    {
        SensorReading? sensor =
            Find(temperatures, s => Equals(s, "GPU Core")) ??
            Find(temperatures, s => !Contains(s, "Hot Spot")) ??
            (temperatures.Count > 0 ? temperatures[0] : null);

        return sensor?.Value;
    }

    /// <summary>
    /// CPU power: the package ("CPU Package", AMD "Package"); null without one, as the others ("CPU Cores",
    /// "Core #1 (SMU)") are only part of it.
    /// </summary>
    public static double? CpuPower(IReadOnlyList<SensorReading> powers) => Find(powers, s => Contains(s, "Package"))?.Value;

    /// <summary>
    /// What a card reports, from its sensors (type, and whether it has a value now). A fan counts when it is listed:
    /// support is decided once at startup, when a fan may have no value yet, and a missing value later shows as "—".
    /// Power counts only with a value: Intel graphics list "GPU Power" but measure it only for programs with admin rights.
    /// </summary>
    public static GpuSensorSupport GpuSupport(IEnumerable<(SensorType Type, bool HasValue)> sensors)
    {
        bool power = false, fanRpm = false, fanPercent = false;
        foreach (var (type, hasValue) in sensors)
        {
            power |= type == SensorType.Power && hasValue;
            fanRpm |= type == SensorType.Fan;
            fanPercent |= type == SensorType.Control;
        }

        return new GpuSensorSupport(power, fanRpm, fanPercent);
    }

    /// <summary>
    /// GPU power: the whole card or chip ("GPU Package", AMD "GPU PPT", "GPU Board Power", "GPU Total", "GPU Power") >
    /// first power sensor (e.g. only "GPU Core").
    /// </summary>
    public static double? GpuPower(IReadOnlyList<SensorReading> powers)
    {
        SensorReading? sensor =
            Find(powers, s => Contains(s, "Package")) ??
            Find(powers, s => Contains(s, "PPT")) ??
            Find(powers, s => Contains(s, "Board")) ??
            Find(powers, s => Contains(s, "Total")) ??
            Find(powers, s => Equals(s, "GPU Power")) ??
            (powers.Count > 0 ? powers[0] : null);

        return sensor?.Value;
    }

    /// <summary>GPU fan: the fastest of its fans (in rpm, or the highest % setting); null without any.</summary>
    public static double? GpuFan(IReadOnlyList<SensorReading> fans) =>
        fans.Count > 0 ? fans.Max(s => s.Value) : null;

    private static SensorReading? Find(IReadOnlyList<SensorReading> sensors, Func<SensorReading, bool> match)
    {
        foreach (var sensor in sensors)
        {
            if (match(sensor))
            {
                return sensor;
            }
        }

        return null;
    }

    private static bool Contains(SensorReading s, string text) => s.Name.Contains(text, StringComparison.OrdinalIgnoreCase);

    private static bool Equals(SensorReading s, string name) => s.Name.Equals(name, StringComparison.OrdinalIgnoreCase);
}
