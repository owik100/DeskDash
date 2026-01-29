using System.Text.Json.Serialization;

namespace DeskDash.API.Models.Widgets.Actions;

/// <summary>
/// Base class for widget actions with JSON polymorphism support.
/// Actions are sent from the mobile client to the API to perform widget-specific operations.
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "action")]
[JsonDerivedType(typeof(SetVolumeAction), "setVolume")]
[JsonDerivedType(typeof(ToggleMuteAction), "toggleMute")]
[JsonDerivedType(typeof(SetMuteAction), "setMute")]
[JsonDerivedType(typeof(ChangeAudioDeviceAction), "changeDevice")]
public abstract class WidgetAction
{
    /// <summary>
    /// ID of the widget that triggered this action.
    /// </summary>
    public string WidgetId { get; set; } = string.Empty;
}
