namespace DeskDash.Server.Models.Dashboard;

/// <summary>
/// Defines the position and size of a widget within a grid layout.
/// </summary>
public class WidgetPosition
{
    /// <summary>
    /// Zero-based row index in the grid.
    /// </summary>
    public int Row { get; set; }

    /// <summary>
    /// Zero-based column index in the grid.
    /// </summary>
    public int Column { get; set; }

    /// <summary>
    /// Number of rows the widget spans (default: 1).
    /// </summary>
    public int RowSpan { get; set; } = 1;

    /// <summary>
    /// Number of columns the widget spans (default: 1).
    /// </summary>
    public int ColumnSpan { get; set; } = 1;
}
