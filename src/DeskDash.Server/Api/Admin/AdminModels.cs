using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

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
    IReadOnlyList<ConnectedDeviceDto> Devices,
    IReadOnlyList<FeatureStatusDto> Features,
    DashboardsStatusDto Dashboards);

public sealed record ConnectedDeviceDto(
    string Device,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Address,
    DateTimeOffset ConnectedAt);

/// <summary>A platform feature: { "feature": "cpuTemperature", "state": "needsSetup", "reason": "..." }.</summary>
public sealed record FeatureStatusDto(
    string Feature,
    string State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Reason);

public sealed record DashboardsStatusDto(int Count, IReadOnlyList<DashboardProblemDto> Problems);

/// <summary>A skipped dashboard file: { "file": "broken.json", "errors": [ "..." ] }.</summary>
public sealed record DashboardProblemDto(string File, IReadOnlyList<string> Errors);

/// <summary>Response of GET /api/admin/dashboards: the valid dashboards with their files, and the skipped files.</summary>
public sealed record AdminDashboardsDto(IReadOnlyList<AdminDashboardDto> Dashboards, IReadOnlyList<DashboardProblemDto> Problems);

public sealed record AdminDashboardDto(string Id, string Name, string Profile, int Pages, string File);

/// <summary>Response of PUT /api/admin/dashboards/{id}.</summary>
public sealed record DashboardSavedDto(string Id, string File, bool Created);

/// <summary>Response of PUT /api/admin/settings.</summary>
/// <param name="RestartRequired">For now every setting is read when the server starts.</param>
public sealed record SettingsSavedDto(JsonObject Settings, bool RestartRequired);

/// <summary>A refused change with every problem found: { "error": "...", "problems": [ "..." ] }.</summary>
public sealed record ProblemsDto(string Error, IReadOnlyList<string> Problems);
