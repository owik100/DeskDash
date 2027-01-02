using DeskDash.Core.Shortcuts;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/shortcuts: the keyboard shortcuts a device may press on this computer. Only the panel, on this computer,
/// adds to the list; a device sends the id of one that is there (shortcuts.press).
/// </summary>
public static class AdminShortcutsEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;
    private const string Example = "{ \"name\": \"Mute\", \"keys\": \"Ctrl+Shift+M\", \"icon\": \"mic-off\" }";

    public static void MapShortcuts(this IEndpointRouteBuilder group)
    {
        group.MapGet("/shortcuts", (ShortcutList shortcuts) => shortcuts.All().Select(Dto).ToList())
            .WithName("GetShortcuts")
            .WithSummary("The keyboard shortcuts a device may press on this PC")
            .Produces<IEnumerable<ShortcutDto>>();

        group.MapPost("/shortcuts", (HttpRequest request, ShortcutList shortcuts, CancellationToken cancellationToken) => SaveAsync(null, request, shortcuts, cancellationToken))
            .WithName("AddShortcut")
            .WithSummary("Let devices press a keyboard shortcut")
            .WithDescription(Example + ": any of Ctrl, Shift, Alt and Win and then one key. Without a name it is called as its keys; the icon is the name of a picture of the app, left out for none.")
            .Produces<ShortcutDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/shortcuts/{id}", (string id, HttpRequest request, ShortcutList shortcuts, CancellationToken cancellationToken) => SaveAsync(id, request, shortcuts, cancellationToken))
            .WithName("ChangeShortcut")
            .WithSummary("Change a shortcut; widgets keep it")
            .WithDescription("The whole of it, as in POST: what is left out is cleared.")
            .Produces<ShortcutDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapDelete("/shortcuts/{id}", Remove)
            .WithName("RemoveShortcut")
            .WithSummary("Take a shortcut off the list: no device can press it from then on")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    /// <summary>Adds a shortcut, or changes the one with the id.</summary>
    private static async Task<IResult> SaveAsync(string? id, HttpRequest request, ShortcutList shortcuts, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<SaveShortcutDto>(request, MaxBodyBytes, Example, cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (KeyChord.Parse(body!.Keys) is not { } keys)
        {
            return Results.BadRequest(new ErrorDto("Choose a key, with or without Ctrl, Shift, Alt and Win before it: Ctrl+Shift+M."));
        }

        if (keys.Reserved is { } reserved)
        {
            return Results.BadRequest(new ErrorDto(reserved));
        }

        var icon = string.IsNullOrEmpty(body.Icon) ? null : body.Icon;
        if (icon is not null && !ShortcutList.IsIconName(icon))
        {
            return Results.BadRequest(new ErrorDto("This is not the name of an icon."));
        }

        try
        {
            if (id is null)
            {
                return shortcuts.Add(body.Name ?? "", keys, icon) is { } added
                    ? Results.Ok(Dto(added))
                    : Results.Conflict(new ErrorDto($"There are {ShortcutList.Max} shortcuts already: remove one first."));
            }

            return shortcuts.Change(id, body.Name ?? "", keys, icon) is { } changed ? Results.Ok(Dto(changed)) : NotFound(id);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static IResult Remove(string id, ShortcutList shortcuts)
    {
        try
        {
            return shortcuts.Remove(id) ? Results.NoContent() : NotFound(id);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static ShortcutDto Dto(SavedShortcut shortcut) => new(shortcut.Id, shortcut.Name, shortcut.Keys, shortcut.Icon);

    private static IResult NotFound(string id) => Results.NotFound(new ErrorDto($"No shortcut with id '{id}'."));
}
