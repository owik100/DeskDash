using DeskDash.Core.Platform;

namespace DeskDash.Core.Data;

public enum DataValueType
{
    Number,
    Bool,
    String,
    Object,
    List,
}

/// <summary>How a key is collected.</summary>
public enum DataCost
{
    /// <summary>Cheap to read (CPU, RAM, audio): collected all the time while the server runs.</summary>
    Cheap,

    /// <summary>Expensive (internet, external tools): collected only while someone needs it.</summary>
    OnDemand,
}

/// <summary>Description of a data key, published in the catalog.</summary>
/// <param name="Key">Leaf key, e.g. "cpu.usage" or "gpu.0.temp".</param>
/// <param name="Unit">Display unit: "%", "°C", "B"...</param>
/// <param name="Precision">Decimal places used to round numbers before comparing and sending; null keeps them as they are.</param>
/// <param name="Feature">Platform feature the key depends on; its state decides whether the key is available.</param>
/// <param name="MaxKey">Key whose value is this number's upper bound, e.g. "ram.total" for "ram.used": a gauge fills up to it.</param>
/// <param name="Constant">The value does not change while the server runs (ram.total): shown as a number, without a chart or levels.</param>
/// <param name="SetBy">
/// The action that sets the value, e.g. "audio.setVolume" for "audio.volume": a setting rather than a reading, so it is
/// changed with a slider or a switch, or shown as a number, without a ring, a chart or levels.
/// </param>
/// <param name="ChoicesKey">The key of the list the value is chosen from, e.g. "audio.devices" for "audio.device".</param>
/// <param name="Unsupported">
/// Why this key never has a value on this machine although its feature works (a graphics card without a temperature
/// sensor): the catalog marks it unsupported with this reason.
/// </param>
/// <param name="Listed">
/// False for a key made for what one widget asks for (the weather of its city): it has values like any other, but the
/// catalog leaves it out, since it is nothing this machine offers to choose from.
/// </param>
public sealed record DataKeyInfo(
    string Key,
    DataValueType Type,
    string Description,
    string? Unit = null,
    int? Precision = null,
    DataCost Cost = DataCost.Cheap,
    PlatformFeature? Feature = null,
    string? MaxKey = null,
    bool Constant = false,
    string? SetBy = null,
    string? ChoicesKey = null,
    string? Unsupported = null,
    bool Listed = true);
