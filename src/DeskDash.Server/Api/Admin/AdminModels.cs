using System.Text.Json.Serialization;
using DeskDash.Core.Data;

namespace DeskDash.Server.Api.Admin;

/// <summary>Response of GET /api/admin/status.</summary>
/// <param name="Listening">The addresses the server listens on, e.g. "http://0.0.0.0:5267".</param>
public sealed record AdminStatusDto(
    string Version,
    DateTimeOffset StartedAt,
    long UptimeSeconds,
    string Platform,
    bool Elevated,
    string DataFolder,
    IReadOnlyList<string> Listening,
    IReadOnlyList<string> Local,
    IReadOnlyList<string> Network,
    IReadOnlyList<ConnectedDeviceDto> Devices,
    IReadOnlyList<FeatureStatusDto> Features,
    DashboardsStatusDto Dashboards,
    UsbStatusDto Usb,
    int Protocol,
    int MinProtocol,
    EncryptionDto Encryption);

/// <summary>
/// The phones' connection: HTTPS with the server's own certificate, which pairing pins.
/// </summary>
/// <param name="Fingerprint">SHA-256 of the certificate, 64 lowercase hex characters.</param>
/// <param name="CheckCode">Its first characters for people to read: "AB12 CD34 EF56".</param>
/// <param name="SecurePort">The HTTPS port phones connect to; null when --urls gives no https address.</param>
/// <param name="DevHttp">Development lets phones connect unencrypted too (the panel shows a warning).</param>
public sealed record EncryptionDto(string Fingerprint, string CheckCode, int? SecurePort, bool DevHttp);

/// <summary>
/// Phones on a USB cable. State: "off", "noAdb", "starting", "watching" or "error"; Message says why it does not
/// watch. Port: the HTTPS port the server listens on, which the phones reach at localhost (not Server.SecurePort while
/// --urls or ASPNETCORE_URLS set another). ManualCommand: what to type by hand while it is off.
/// </summary>
public sealed record UsbStatusDto(
    string State,
    int Port,
    string? Adb,
    string? Message,
    IReadOnlyList<UsbDeviceDto> Devices,
    string ManualCommand);

/// <param name="State">As adb says: "device" (ready), "unauthorized" (allow USB debugging on the phone), "offline"...</param>
/// <param name="Forwarded">The phone reaches the server at localhost:port.</param>
public sealed record UsbDeviceDto(string Serial, string State, bool Forwarded, string? Error);

/// <param name="DeviceId">The paired device's id, as in GET /api/admin/devices.</param>
public sealed record ConnectedDeviceDto(
    string DeviceId,
    string Device,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Address,
    DateTimeOffset ConnectedAt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? App,
    int Protocol);

/// <summary>A platform feature: { "feature": "cpuTemperature", "state": "needsSetup", "reason": "...", "steps": [ "..." ] }.</summary>
public sealed record FeatureStatusDto(
    string Feature,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Reason,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Steps);

public sealed record DashboardsStatusDto(int Count, IReadOnlyList<DashboardProblemDto> Problems);

/// <summary>A skipped dashboard file: { "file": "broken.json", "errors": [ "..." ] }.</summary>
public sealed record DashboardProblemDto(string File, IReadOnlyList<string> Errors);

/// <summary>Response of GET /api/admin/dashboards: the valid dashboards with their files, and the skipped files.</summary>
/// <param name="Folder">The folder the dashboards' files are in.</param>
public sealed record AdminDashboardsDto(IReadOnlyList<AdminDashboardDto> Dashboards, IReadOnlyList<DashboardProblemDto> Problems, string Folder);

public sealed record AdminDashboardDto(string Id, string Name, string Profile, int Pages, string File);

/// <summary>A place found by name: { "name": "Kraków", "region": "Lesser Poland", "country": "Poland", "key": "weather.n50-06_e19-94.report" }.</summary>
public sealed record WeatherPlaceDto(
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Region,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Country,
    string Key);

/// <summary>A currency to choose: { "code": "PLN", "name": "Polish złoty", "forCoins": true }.</summary>
/// <param name="ForCoins">Whether the prices of cryptocurrencies come in it.</param>
public sealed record CurrencyDto(string Code, string Name, bool ForCoins);

/// <summary>A cryptocurrency to choose: { "id": "bitcoin", "symbol": "BTC", "name": "Bitcoin" }; its data key has the id.</summary>
public sealed record CoinDto(string Id, string Symbol, string Name);

/// <summary>A feed added: { "id": "1f0a22b3c4d5", "name": "BBC News", "url": "https://...", "key": "feed.1f0a22b3c4d5.items" }.</summary>
public sealed record FeedDto(string Id, string Name, string Url, string Key);

/// <summary>Body of POST /api/admin/feeds.</summary>
public sealed record AddFeedDto(string? Url);

/// <summary>A channel added: { "id": "1f0a22b3c4d5", "name": "YouTube", "service": "youtube", "key": "channel.1f0a22b3c4d5.stats" }; on Twitch "twitch" and "twitch.1f0a22b3c4d5.stats".</summary>
public sealed record ChannelDto(string Id, string Name, string Service, string Key);

/// <summary>Body of POST /api/admin/channels.</summary>
public sealed record AddChannelDto(string? Url);

/// <summary>Whether a key of the YouTube Data API is saved.</summary>
public sealed record YouTubeDto(bool HasKey);

/// <summary>Body of PUT /api/admin/youtube; "" removes the key.</summary>
public sealed record YouTubeChangeDto(string? Key)
{
    // Not in a log by accident.
    public override string ToString() => nameof(YouTubeChangeDto);
}

/// <summary>Whether a Twitch account is connected; while the user has to confirm a code, the code and the page of Twitch for it.</summary>
/// <param name="Problem">Why the last try, or the connection there was, ended.</param>
public sealed record TwitchDto(bool Connected, string? Code, string? Url, string? Problem);

/// <summary>
/// An app or a web page a device may open: { "id": "3f9a1c07b2e4", "name": "OBS Studio", "kind": "startMenu", "target": "...",
/// "takesArguments": false, "icon": "...", "ownIcon": false, "missing": false }.
/// </summary>
/// <param name="Kind">startMenu, file or web.</param>
/// <param name="Arguments">Left out when there are none.</param>
/// <param name="TakesArguments">Whether it can have arguments: a program or a batch file added by its path.</param>
/// <param name="Icon">The id for /api/apps/icon/{id}; left out when it has none.</param>
/// <param name="OwnIcon">The icon is a picture the user gave it.</param>
/// <param name="Missing">It is not on this PC any more.</param>
public sealed record AppDto(
    string Id,
    string Name,
    string Kind,
    string Target,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Arguments,
    bool TakesArguments,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon,
    bool OwnIcon,
    bool Missing);

/// <summary>An app of the Start menu, to choose from: { "name": "OBS Studio", "target": "shell:AppsFolder\\..." }.</summary>
public sealed record InstalledAppDto(string Name, string Target);

/// <summary>Body of POST /api/admin/apps; without a name it gets one from the target.</summary>
public sealed record AddAppDto(string? Target, string? Name, string? Arguments);

/// <summary>Body of PUT /api/admin/apps/{id}; arguments null or "" for none.</summary>
public sealed record AppChangeDto(string? Name, string? Arguments);

/// <summary>A keyboard shortcut devices may press: { "id": "1f0a22b3c4d5", "name": "Mute", "keys": "Ctrl+Shift+M", "icon": "mic-off" }.</summary>
/// <param name="Icon">The name of a picture the app has; left out when it has none.</param>
public sealed record ShortcutDto(
    string Id,
    string Name,
    string Keys,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon);

/// <summary>Body of POST /api/admin/shortcuts and PUT /api/admin/shortcuts/{id}.</summary>
public sealed record SaveShortcutDto(string? Name, string? Keys, string? Icon);

/// <summary>A calendar added: { "id": "1f0a22b3c4d5", "name": "Home", "host": "calendar.google.com", "key": "calendar.1f0a22b3c4d5.events", "lost": false }.</summary>
/// <param name="Lost">Its address can't be decrypted on this PC: it has to be added again.</param>
public sealed record CalendarDto(string Id, string Name, string Host, string Key, bool Lost);

/// <summary>Body of POST /api/admin/calendars.</summary>
public sealed record AddCalendarDto(string? Url)
{
    // Not in a log by accident: whoever has the address can read the calendar.
    public override string ToString() => nameof(AddCalendarDto);
}

/// <summary>OBS on this PC: { "port": 4455, "hasPassword": true, "state": "ready" }.</summary>
/// <param name="State">"ready", "off" (OBS doesn't run) or "setup" (the message says what to do).</param>
public sealed record ObsDto(
    int Port,
    bool HasPassword,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Message);

/// <summary>Body of PUT /api/admin/obs; the password left out to keep the saved one, "" for none.</summary>
public sealed record ObsChangeDto(int Port, string? Password)
{
    // Not in a log by accident.
    public override string ToString() => nameof(ObsChangeDto);
}

/// <summary>Response of PUT /api/admin/dashboards/{id}.</summary>
public sealed record DashboardSavedDto(string Id, string File, bool Created);

/// <summary>
/// Response of GET and PUT /api/admin/settings: the settings in use, how the server is running and whether it needs a
/// restart. <see cref="Settings"/> has the shape PUT takes.
/// </summary>
/// <param name="RestartRequired">The port differs from the one the server listens on; it applies after a restart.</param>
/// <param name="File">Full path of settings.json.</param>
/// <param name="FileError">What is wrong with settings.json; while it is set, the server keeps the settings it had.</param>
/// <param name="Problems">Values in the settings that can't be used, with what is used instead.</param>
public sealed record AdminSettingsDto(
    SettingsValuesDto Settings,
    RunningServerDto Running,
    bool RestartRequired,
    string File,
    string? FileError,
    IReadOnlyList<string> Problems);

/// <summary>
/// The settings the panel edits. Warning and critical levels are not here: each widget sets its own in the dashboard.
/// </summary>
public sealed record SettingsValuesDto(
    ServerSettingsDto Server,
    LhmSettingsDto LibreHardwareMonitor,
    DemandSettingsDto Demand,
    UsbSettingsDto Usb,
    LogsSettingsDto Logs,
    NetworkSettingsDto Network,
    BrowserSettingsDto Browser);

/// <summary>Dashboard in a web browser (off by default: its pairing and cookie endpoints answer 404).</summary>
public sealed record BrowserSettingsDto(bool Enabled);

/// <summary>
/// The id of the network card the speed is measured on ("" adds up the connected physical cards), and the host the
/// ping goes to ("" for none).
/// </summary>
public sealed record NetworkSettingsDto(string Adapter, string PingHost);

/// <summary>A network card the panel offers for Network.Adapter.</summary>
public sealed record NetworkAdapterDto(string Id, string Name, string Description, bool Connected, bool Hardware);

/// <summary>Whether the log also goes to logs\ in the data folder.</summary>
public sealed record LogsSettingsDto(bool WriteToFile);

/// <summary>Phones on a USB cable set up automatically (adb reverse); AdbPath "" finds adb.</summary>
public sealed record UsbSettingsDto(bool AutoForward, string AdbPath);

/// <summary>
/// The ports; they apply after a restart. Port: plain HTTP for this computer only (the panel); SecurePort: HTTPS on
/// every network card (phones).
/// </summary>
public sealed record ServerSettingsDto(int Port, int SecurePort);

/// <summary>
/// The LibreHardwareMonitor web server's data.json for the CPU temperature, power and fan ("" turns it off), and the
/// motherboard fan that is the CPU's (its SensorId; "" takes only one named "CPU").
/// </summary>
public sealed record LhmSettingsDto(string DataUrl, string CpuFan);

/// <summary>A motherboard fan the LibreHardwareMonitor app reports, offered for LibreHardwareMonitor.CpuFan; Rpm null: no reading.</summary>
public sealed record LhmFanDto(string Id, string Name, double? Rpm);

/// <summary>How long one GET /api/data keeps on-demand sources running.</summary>
public sealed record DemandSettingsDto(double HttpLeaseSeconds);

/// <summary>What the server listens on since it started.</summary>
/// <param name="AddressOverride">
/// The address from --urls or ASPNETCORE_URLS (Visual Studio sets it from launchSettings.json); while set, Server.Port
/// is not used. Null otherwise.
/// </param>
public sealed record RunningServerDto(int Port, int SecurePort, string? AddressOverride);

/// <summary>A refused change with every problem found: { "error": "...", "problems": [ "..." ] }.</summary>
public sealed record ProblemsDto(string Error, IReadOnlyList<string> Problems);
