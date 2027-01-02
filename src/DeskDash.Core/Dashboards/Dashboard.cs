using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace DeskDash.Core.Dashboards;

/// <summary>
/// A screen layout for a client: pages the user switches between, each with widgets that point at data keys and
/// actions. The same shape is stored in Dashboards/*.json and sent by GET /api/dashboards/{id}.
/// </summary>
public sealed record Dashboard
{
    /// <summary>Lowercase id used in URLs, e.g. "pc-monitoring".</summary>
    public required string Id { get; init; }

    public required string Name { get; init; }

    /// <summary>
    /// The screen the dashboard is made for: "phone-portrait" or "phone-landscape" (<see cref="DashboardProfiles"/>).
    /// It sets the orientation the client shows it in and the default grid.
    /// </summary>
    public string Profile { get; init; } = DashboardRules.DefaultProfile;

    /// <summary>
    /// Grid columns, shared by all pages. Every page fills exactly one screen, so columns × rows divide the screen.
    /// Left out (0): the profile's (4 in portrait, 8 in landscape).
    /// </summary>
    public int Columns { get; init; }

    /// <summary>Grid rows, shared by all pages. Left out (0): the profile's (8 in portrait, 4 in landscape).</summary>
    public int Rows { get; init; }

    /// <summary>
    /// How its widgets look on the device: "basic" or "neon" (the app's mobile/constants/widget-styles.ts). Chosen in the
    /// panel's editor. A name the app does not know shows as Basic, so a new style needs no new server.
    /// </summary>
    public string Style { get; init; } = DashboardRules.DefaultStyle;

    /// <summary>
    /// How much of the screen's height something covers at the bottom, in percent (0–<see cref="DashboardRules.MaxCoveredBottom"/>),
    /// e.g. the edge of a stand the phone is on: the client draws nothing there and fits the pages above it. Left out: 0.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public int CoveredBottom { get; init; }

    /// <summary>
    /// Where the covered part starts, in percent of the screen's width from the left; widgets beside it reach the bottom.
    /// Left out: 0, the left edge.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? CoveredFrom { get; init; }

    /// <summary>Where the covered part ends, as <see cref="CoveredFrom"/>. Left out: 100, the right edge.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? CoveredTo { get; init; }

    /// <summary>
    /// More covered places beside the one from <see cref="CoveredFrom"/> to <see cref="CoveredTo"/>, as high as it, e.g. the
    /// other foot of a stand; at most <see cref="DashboardRules.MaxCoveredAlso"/>. Left out when there are none.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<CoveredPlace>? CoveredAlso { get; init; }

    /// <summary>
    /// The client keeps the top bar away, so the pages get its room, and shows it over them when it is asked for.
    /// Left out: false, the bar is always there.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool HideTopBar { get; init; }

    /// <summary>
    /// Mini widgets at the right of the top bar, before the buttons, in order, at most <see cref="DashboardRules.MaxHeadWidgets"/>.
    /// Left out when there are none.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<HeadWidget>? Head { get; init; }

    public required IReadOnlyList<DashboardPage> Pages { get; init; }
}

/// <summary>A covered place at the bottom of the screen, in percent of its width from the left.</summary>
public sealed record CoveredPlace
{
    public required int From { get; init; }

    public required int To { get; init; }
}

/// <summary>
/// A mini widget in the top bar showing data of the device itself, e.g. "clock", "battery". The server checks only the
/// form of <see cref="Kind"/> and passes <see cref="Config"/> on as it is; the app skips a kind it does not know, so a
/// new kind needs no new server.
/// </summary>
public sealed record HeadWidget
{
    public required string Kind { get; init; }

    /// <summary>Settings for the client (e.g. { "format": "12h" } for the clock), passed on as they are.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public JsonObject? Config { get; init; }
}

/// <summary>A page (tab) of a dashboard. Clients render and subscribe to the active page only.</summary>
public sealed record DashboardPage
{
    /// <summary>Unique within the dashboard.</summary>
    public required string Id { get; init; }

    public required string Name { get; init; }

    public IReadOnlyList<DashboardWidget> Widgets { get; init; } = [];
}

/// <summary>
/// A widget: <see cref="Kind"/> is how it looks, <see cref="Bind"/> which data and actions it uses.
/// { "id": "vol", "kind": "slider", "title": "Volume", "bind": { "value": "audio.volume", "set": "audio.setVolume" } }
/// </summary>
public sealed record DashboardWidget
{
    /// <summary>Unique within the whole dashboard, not only its page.</summary>
    public required string Id { get; init; }

    /// <summary>
    /// The look: "value", "gauge", "slider", "buttons", "toggle", "select", "swap", "media", "button", "clock", "html", ... The server checks only
    /// its form, so a new kind needs no server change; a client shows kinds it does not know as a placeholder.
    /// </summary>
    public required string Kind { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Title { get; init; }

    /// <summary>
    /// Slot name → data key or action id. Built-in kinds use "value" (a data key), "set" (an action called with
    /// { "value": ... }) and "options" (a data key with a list of { id, name }); an "html" widget names its own slots.
    /// Empty for widgets that need no data, e.g. a clock.
    /// </summary>
    public IReadOnlyDictionary<string, string> Bind { get; init; } = new Dictionary<string, string>();

    /// <summary>Optional: widgets without a position fill the first free cells, in order.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public WidgetPosition? Position { get; init; }

    /// <summary>
    /// Settings for the client (e.g. { "step": 5, "accent": "#2dd4bf" }), passed on as they are. The server reads only
    /// "warning" and "critical" (numbers), the levels it computes this widget's status from (<see cref="WidgetLevelsIndex"/>).
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public JsonObject? Config { get; init; }
}

/// <summary>Cell of a widget in the page grid; rows and columns count from 0.</summary>
public sealed record WidgetPosition
{
    public required int Row { get; init; }

    public required int Column { get; init; }

    public int RowSpan { get; init; } = 1;

    public int ColumnSpan { get; init; } = 1;
}
