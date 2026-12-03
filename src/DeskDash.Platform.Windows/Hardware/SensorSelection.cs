namespace DeskDash.Platform.Windows.Hardware;

/// <summary>A sensor value read from LibreHardwareMonitor, reduced to what the selection rules need.</summary>
internal readonly record struct SensorReading(string Name, double Value);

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
