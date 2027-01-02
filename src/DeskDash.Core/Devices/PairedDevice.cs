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

    /// <summary>What the panel set for <see cref="StrongActions"/>; null when it never did.</summary>
    [JsonPropertyName("strongActions")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? StrongActionsChoice { get; init; }

    /// <summary>
    /// Whether it may run strong actions (<see cref="Actions.ActionClass.Strong"/>), such as starting programs. Until the
    /// panel says otherwise the app may and a browser may not (user's decision 2026-12-29): a browser does not check this
    /// computer's certificate, so its session is easier to take over.
    /// </summary>
    [JsonIgnore]
    public bool StrongActions => StrongActionsChoice ?? Kind == DeviceKind.App;

    /// <summary>
    /// Whether it sees the questions of AI programs on this computer and may answer them. Off until the panel turns it on:
    /// they say what the user works on, and the answer decides what the program does next.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool AnswersAgents { get; init; }

    /// <summary>
    /// Whether it sees what AI programs on this computer want to do, such as a command to run, and may allow it. Apart from
    /// <see cref="AnswersAgents"/> and off until the panel turns it on: with it a device can have commands run here.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ApprovesAgents { get; init; }

    /// <summary>
    /// Whether it may move the pointer of this computer and click. Apart from <see cref="StrongActions"/> and off until the
    /// panel turns it on, for the app too (user's decision 2027-01-02): a mouse reaches everything on the screen, not only
    /// what is on a list.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ControlsMouse { get; init; }
}

/// <summary>A device just paired, with its token: the only time the token exists outside the device.</summary>
public sealed record NewDevice(PairedDevice Device, string Token);
