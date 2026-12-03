using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Actions;

/// <summary>
/// Describes an action as the catalog shows it.
/// </summary>
/// <param name="Id">Action id, e.g. "audio.setVolume". Clients call actions only by id.</param>
/// <param name="Description">What the action does, in English.</param>
/// <param name="Value">The "value" argument, or null when the action takes none (e.g. "audio.toggleMute").</param>
/// <param name="Confirm">Whether the client must ask for confirmation first (hold the button).</param>
/// <param name="Feature">Platform feature the action needs; null = always available.</param>
public sealed record ActionInfo(
    string Id,
    string Description,
    ActionValue? Value = null,
    ActionConfirm Confirm = ActionConfirm.None,
    PlatformFeature? Feature = null);

/// <summary>
/// The single argument of an action: { "value": ... }. A widget bound to an action sends only this,
/// so it needs to know nothing else about the action.
/// </summary>
/// <param name="Type">JSON type of the value.</param>
/// <param name="Min">Smallest allowed number (numbers only).</param>
/// <param name="Max">Largest allowed number (numbers only).</param>
public sealed record ActionValue(DataValueType Type, double? Min = null, double? Max = null);

public enum ActionConfirm
{
    None,

    /// <summary>The client must require holding the button, e.g. for shutting the PC down.</summary>
    Hold,
}
