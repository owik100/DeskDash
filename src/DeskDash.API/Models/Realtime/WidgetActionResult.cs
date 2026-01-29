namespace DeskDash.API.Models.Realtime;

/// <summary>
/// Result of a widget action execution.
/// </summary>
public class WidgetActionResult
{
    /// <summary>
    /// Whether the action was successful.
    /// </summary>
    public bool Success { get; set; }

    /// <summary>
    /// ID of the widget that triggered the action.
    /// </summary>
    public string WidgetId { get; set; } = string.Empty;

    /// <summary>
    /// Error message if the action failed.
    /// </summary>
    public string? Error { get; set; }

    /// <summary>
    /// Optional: Updated data for the widget after the action.
    /// </summary>
    public object? UpdatedData { get; set; }

    public static WidgetActionResult Ok(string widgetId, object? updatedData = null) => new()
    {
        Success = true,
        WidgetId = widgetId,
        UpdatedData = updatedData
    };

    public static WidgetActionResult Fail(string widgetId, string error) => new()
    {
        Success = false,
        WidgetId = widgetId,
        Error = error
    };
}
