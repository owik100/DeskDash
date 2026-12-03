using System.Text.RegularExpressions;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;

namespace DeskDash.Core.Dashboards;

/// <summary>
/// What a valid dashboard looks like. The limits keep a phone fast: it renders only the active page, so the cost
/// depends on the widgets on one page, not on how many pages there are.
/// </summary>
public static partial class DashboardRules
{
    public const int MaxPages = 15;
    public const int MaxWidgetsPerPage = 10;
    public const int MaxColumns = 12;
    public const int MaxRows = 50;
    public const int MaxNameLength = 100;
    public const int MaxBindSlots = 20;
    public const string DefaultProfile = "phone-portrait";

    /// <summary>Slots of built-in kinds that must hold a data key; "set" must hold an action id.</summary>
    private static readonly HashSet<string> DataSlots = new(StringComparer.Ordinal) { "value", "options" };
    private const string ActionSlot = "set";

    /// <summary>Ids of dashboards, pages and widgets: lowercase letters, digits, "-" and "_", up to 64 characters.</summary>
    public static bool IsValidId(string? id) => id is not null && IdRegex().IsMatch(id);

    /// <summary>
    /// Every problem in the dashboard, each with where it is ("pages[1].widgets[0] 'cpu': ..."); empty when valid.
    /// </summary>
    public static IReadOnlyList<string> Validate(Dashboard dashboard)
    {
        var errors = new List<string>();

        CheckId(errors, "id", dashboard.Id);
        CheckName(errors, "name", dashboard.Name);
        if (!IsValidId(dashboard.Profile))
        {
            errors.Add($"profile: '{dashboard.Profile}' is not a valid profile name (lowercase letters, digits, '-').");
        }

        if (dashboard.Columns is < 1 or > MaxColumns)
        {
            errors.Add($"columns: {dashboard.Columns} is out of range 1–{MaxColumns}.");
        }

        if (dashboard.Pages.Count == 0)
        {
            errors.Add("pages: a dashboard needs at least one page.");
        }
        else if (dashboard.Pages.Count > MaxPages)
        {
            errors.Add($"pages: {dashboard.Pages.Count} pages; at most {MaxPages} are allowed.");
        }

        var pageIds = new HashSet<string>(StringComparer.Ordinal);
        var widgetIds = new HashSet<string>(StringComparer.Ordinal);
        for (var p = 0; p < dashboard.Pages.Count; p++)
        {
            var page = dashboard.Pages[p];
            var pagePath = $"pages[{p}]";
            if (page is null)
            {
                // JSON null in a list: the serializer checks nullability of properties, not of list items.
                errors.Add($"{pagePath}: is null.");
                continue;
            }

            CheckId(errors, $"{pagePath}.id", page.Id);
            if (IsValidId(page.Id) && !pageIds.Add(page.Id))
            {
                errors.Add($"{pagePath}.id: '{page.Id}' is used by another page.");
            }

            CheckName(errors, $"{pagePath}.name", page.Name);
            if (page.Widgets.Count > MaxWidgetsPerPage)
            {
                errors.Add($"{pagePath}.widgets: {page.Widgets.Count} widgets; at most {MaxWidgetsPerPage} per page are allowed.");
            }

            for (var w = 0; w < page.Widgets.Count; w++)
            {
                var widget = page.Widgets[w];
                var widgetPath = $"{pagePath}.widgets[{w}]";
                if (widget is null)
                {
                    errors.Add($"{widgetPath}: is null.");
                    continue;
                }

                CheckId(errors, $"{widgetPath}.id", widget.Id);
                if (IsValidId(widget.Id) && !widgetIds.Add(widget.Id))
                {
                    errors.Add($"{widgetPath}.id: '{widget.Id}' is used by another widget; widget ids are unique in the whole dashboard.");
                }

                CheckWidget(errors, $"{widgetPath} '{widget.Id}'", widget, dashboard.Columns);
            }

            CheckOverlaps(errors, pagePath, page);
        }

        return errors;
    }

    private static void CheckWidget(List<string> errors, string path, DashboardWidget widget, int columns)
    {
        if (!KindRegex().IsMatch(widget.Kind))
        {
            errors.Add($"{path}: kind '{widget.Kind}' is not a valid kind name (lowercase letters, digits, '-').");
        }

        if (widget.Title is { Length: > MaxNameLength })
        {
            errors.Add($"{path}: title is longer than {MaxNameLength} characters.");
        }

        if (widget.Bind.Count > MaxBindSlots)
        {
            errors.Add($"{path}: {widget.Bind.Count} bind slots; at most {MaxBindSlots} are allowed.");
        }

        foreach (var (slot, target) in widget.Bind)
        {
            if (!SlotRegex().IsMatch(slot))
            {
                errors.Add($"{path}: bind slot '{slot}' is not a valid name (a letter, then letters, digits or '_').");
            }
            else if (DataSlots.Contains(slot) && !DataKeys.IsValidKey(target))
            {
                errors.Add($"{path}: bind '{slot}' must be a data key such as 'cpu.usage', not '{target}'.");
            }
            else if (!ActionDispatcher.IsValidId(target))
            {
                // Valid action ids include every valid data key, so this covers the "set" slot and the free slots of an html widget.
                errors.Add(slot == ActionSlot
                    ? $"{path}: bind '{slot}' must be an action id such as 'audio.setVolume', not '{target}'."
                    : $"{path}: bind '{slot}' must be a data key or an action id, not '{target}'.");
            }
        }

        if (widget.Position is { } position)
        {
            if (position.Row < 0 || position.Column < 0 || position.RowSpan < 1 || position.ColumnSpan < 1)
            {
                errors.Add($"{path}: position needs row and column of 0 or more and spans of 1 or more.");
            }
            else if (position.Column + position.ColumnSpan > columns)
            {
                errors.Add($"{path}: position reaches column {position.Column + position.ColumnSpan - 1}, but the dashboard has {columns} columns (0–{columns - 1}).");
            }
            else if (position.Row + position.RowSpan > MaxRows)
            {
                errors.Add($"{path}: position reaches row {position.Row + position.RowSpan - 1}; at most {MaxRows} rows are allowed.");
            }
        }
    }

    /// <summary>Widgets with a position must not cover the same cell. Widgets without one fill the free cells later.</summary>
    private static void CheckOverlaps(List<string> errors, string pagePath, DashboardPage page)
    {
        var taken = new Dictionary<(int Row, int Column), string>();
        foreach (var widget in page.Widgets)
        {
            if (widget?.Position is not { Row: >= 0, Column: >= 0, RowSpan: >= 1, ColumnSpan: >= 1 } p || p.Row + p.RowSpan > MaxRows || p.Column + p.ColumnSpan > MaxColumns)
            {
                continue; // no position, or an invalid one that is reported already
            }

            var cells = (from row in Enumerable.Range(p.Row, p.RowSpan)
                         from column in Enumerable.Range(p.Column, p.ColumnSpan)
                         select (row, column)).ToList();
            var clash = cells.Where(taken.ContainsKey).Select(c => ((int Row, int Column)?)c).FirstOrDefault();
            if (clash is { } cell)
            {
                errors.Add($"{pagePath}: widgets '{taken[cell]}' and '{widget.Id}' both cover row {cell.Row}, column {cell.Column}.");
                continue;
            }

            foreach (var c in cells)
            {
                taken[c] = widget.Id;
            }
        }
    }

    private static void CheckId(List<string> errors, string path, string id)
    {
        if (!IsValidId(id))
        {
            errors.Add($"{path}: '{id}' is not a valid id (lowercase letters, digits, '-' and '_', up to 64 characters).");
        }
    }

    private static void CheckName(List<string> errors, string path, string name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            errors.Add($"{path}: must not be empty.");
        }
        else if (name.Length > MaxNameLength)
        {
            errors.Add($"{path}: longer than {MaxNameLength} characters.");
        }
    }

    [GeneratedRegex(@"^[a-z0-9][a-z0-9_-]{0,63}$")]
    private static partial Regex IdRegex();

    [GeneratedRegex(@"^[a-z][a-z0-9-]{0,63}$")]
    private static partial Regex KindRegex();

    [GeneratedRegex(@"^[a-zA-Z][a-zA-Z0-9_]{0,31}$")]
    private static partial Regex SlotRegex();
}
