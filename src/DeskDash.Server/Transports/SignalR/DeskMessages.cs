using DeskDash.Server.Api;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>First call of every client: { "protocol": 2, "device": "Pixel 7", "token": "..." }.</summary>
/// <param name="Device">A name for the log; a paired device is shown under the name it has in devices.json.</param>
/// <param name="Token">
/// The device's token from pairing, or the viewer token of the admin panel and its preview. Required: without a
/// valid one Hello is refused.
/// </param>
/// <param name="App">The app's version, e.g. "0.1.0", shown in the admin panel next to the device. Optional.</param>
/// <param name="Kind">
/// "admin" for the admin panel, "device" or left out otherwise. Only for the log: what a client may do comes from
/// its token, and only paired devices are listed among connected devices.
/// </param>
public sealed record HelloMessage(int Protocol, string? Device, string? Token, string? Kind = null, string? App = null);

/// <summary>Answer to <see cref="HelloMessage"/>: { "protocol": 2, "server": "1.0.0" }.</summary>
/// <param name="Protocol">The protocol version this connection uses: the one the client asked for.</param>
/// <param name="Server">The server's version, e.g. for the app's settings.</param>
public sealed record WelcomeMessage(int Protocol, string Server);

/// <summary>
/// Values sent to a client: the full state of new subscriptions, then only what changed.
/// { "ts": 1764800000, "values": { "cpu.usage": { "v": 91, "w": { "pc-monitoring/cpu-usage": "warning" } } } }.
/// </summary>
public sealed record DataMessage(long Ts, IReadOnlyDictionary<string, DataValueDto> Values);

/// <summary>
/// The last minute of subscribed number keys, sent right after the values of a new subscription, so a chart is full
/// at once: { "ts": 1764800070, "keys": { "cpu.usage": { "from": 1764800000, "v": [ 12, 13, null, 14 ] } } }.
/// One reading a second from "from" (Unix seconds); null: no reading that second (no value, or a stale one).
/// </summary>
public sealed record HistoryMessage(long Ts, IReadOnlyDictionary<string, HistorySeriesDto> Keys);

public sealed record HistorySeriesDto(long From, IReadOnlyList<double?> V);

/// <summary>Methods the server calls on SignalR clients.</summary>
public interface IDeskClient
{
    /// <summary>New values of subscribed keys (client method "Data").</summary>
    Task Data(DataMessage message);

    /// <summary>The last minute of number keys just subscribed to (client method "History").</summary>
    Task History(HistoryMessage message);

    /// <summary>
    /// A dashboard was added, changed or removed (in the admin panel or by editing a file); sent to every client
    /// without arguments, so it fetches the dashboard it shows again (client method "DashboardsChanged").
    /// </summary>
    Task DashboardsChanged();

    /// <summary>
    /// The catalog changed; clients fetch GET /api/catalog again. Not sent at the moment (nothing in the catalog
    /// changes while the server runs); kept so clients already listen when a later catalog change needs it
    /// (client method "CatalogChanged", without arguments).
    /// </summary>
    Task CatalogChanged();
}

/// <summary>
/// Version of the client-server protocol: the hub's messages and the device API under /api. The server and the app
/// are released separately, so the server takes every client from <see cref="MinVersion"/> to <see cref="Version"/>:
/// a new server keeps working with an older app until the app is updated.
/// </summary>
/// <remarks>
/// Raise <see cref="Version"/> only for a change an older app can't cope with: not for new fields, endpoints or
/// widget kinds, which an older app skips. Keep answering the older versions as before, and raise
/// <see cref="MinVersion"/> only when the server stops doing so. An app newer than the server is refused, so a new
/// protocol is released in the server first. The app's PROTOCOL_VERSION (mobile/lib/protocol/client.ts) has to be in
/// this range: a test of the admin panel checks it.
/// </remarks>
public static class DeskProtocol
{
    /// <summary>The oldest protocol the server still takes.</summary>
    public const int MinVersion = 2;

    /// <summary>The newest protocol, the one the server speaks.</summary>
    public const int Version = 2;

    /// <summary>The versions taken, for messages: "1" or "1 to 3".</summary>
    public static string Range => MinVersion == Version ? $"{Version}" : $"{MinVersion} to {Version}";
}
