using System.Text.Json.Serialization;

namespace DeskDash.Core.Devices;

/// <summary>
/// A device that exchanged a pairing code for its token. The server keeps only the token's SHA-256 hash, so
/// devices.json alone is not enough to connect as the device.
/// </summary>
/// <param name="Id">Random, given by the server, e.g. "3f9a1c07b2e4".</param>
/// <param name="Name">What the device called itself when pairing ("Pixel 7"); the panel can rename it.</param>
/// <param name="TokenHash">SHA-256 of the token, lowercase hex.</param>
/// <param name="DashboardId">The dashboard the device shows, set in the panel; null lets the device choose.</param>
public sealed record PairedDevice(string Id, string Name, string TokenHash, string? DashboardId, DateTimeOffset PairedAt)
{
    /// <summary>
    /// What kind of client it is; <see cref="DeviceKind.App"/> for app devices and for devices.json written before
    /// kinds existed.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public DeviceKind Kind { get; init; } = DeviceKind.App;

    /// <summary>
    /// Whether it may run strong actions (<see cref="Actions.ActionClass.Strong"/>), such as starting programs. Off until
    /// turned on in the panel, for each device on its own: whoever took over its token could run them too.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool StrongActions { get; init; }
}

/// <summary>A device just paired, with its token: the only time the token exists outside the device.</summary>
public sealed record NewDevice(PairedDevice Device, string Token);
