using DeskDash.Server.Api;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>First call of every client: { "protocol": 1, "device": "phone-owik", "token": null }.</summary>
/// <param name="Token">Pairing token; not checked until phase 4.</param>
/// <param name="Kind">
/// Who connects: left out (or "device") for devices that show dashboards (phone, ESP32 screen), "admin" for the
/// admin panel, which is not listed among connected devices.
/// </param>
public sealed record HelloMessage(int Protocol, string? Device, string? Token, string? Kind = null)
{
    public const string AdminKind = "admin";

    public bool IsAdmin => string.Equals(Kind, AdminKind, StringComparison.OrdinalIgnoreCase);
}

/// <summary>Answer to <see cref="HelloMessage"/>: { "protocol": 1, "server": "1.0.0" }.</summary>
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

/// <summary>Version of the client-server protocol. A client with another major version is refused in Hello.</summary>
public static class DeskProtocol
{
    public const int Version = 1;
}
