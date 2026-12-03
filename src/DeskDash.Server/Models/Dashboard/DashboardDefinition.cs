namespace DeskDash.Server.Models.Dashboard;

/// <summary>
/// Represents a complete dashboard definition that can be serialized to JSON
/// and shared between PC app and mobile client.
/// </summary>
public class DashboardDefinition
{
    /// <summary>
    /// Unique identifier for the dashboard.
    /// </summary>
    public string Id { get; set; } = Guid.NewGuid().ToString();

    /// <summary>
    /// Display name of the dashboard.
    /// </summary>
    public string Name { get; set; } = string.Empty;

    /// <summary>
    /// When the dashboard was created.
    /// </summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// When the dashboard was last modified.
    /// </summary>
    public DateTime ModifiedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Number of columns in the grid layout.
    /// </summary>
    public int Columns { get; set; } = 2;

    /// <summary>
    /// Theme identifier (e.g., "dark", "light").
    /// </summary>
    public string Theme { get; set; } = "dark";

    /// <summary>
    /// Collection of widget instances in this dashboard.
    /// </summary>
    public List<WidgetInstance> Widgets { get; set; } = new();
}
