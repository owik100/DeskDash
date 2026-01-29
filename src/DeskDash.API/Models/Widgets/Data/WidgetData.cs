using System.Text.Json.Serialization;

namespace DeskDash.API.Models.Widgets.Data;

/// <summary>
/// Base class for widget data with JSON polymorphism support.
/// The $type discriminator is used to identify the concrete type during deserialization.
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "$type")]
[JsonDerivedType(typeof(SystemMetricData), "system")]
[JsonDerivedType(typeof(AudioVolumeData), "audio")]
[JsonDerivedType(typeof(AudioDevicesData), "devices")]
[JsonDerivedType(typeof(SystemOverviewData), "overview")]
public abstract class WidgetData
{
}
