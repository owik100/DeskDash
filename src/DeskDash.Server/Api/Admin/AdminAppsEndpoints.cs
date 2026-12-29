using DeskDash.Core.Apps;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/apps: the apps and web pages a device may open on this computer. Only the panel, on this computer, adds to
/// the list; a device sends the id of one that is there (apps.open).
/// </summary>
public static class AdminAppsEndpoints
{
    private const int MaxBodyBytes = 16 * 1024;

    public static void MapApps(this IEndpointRouteBuilder group)
    {
        group.MapGet("/apps", (AppList apps, AppIcons icons, IAppLauncher launcher) => apps.All().Select(app => Dto(app, icons, launcher)).ToList())
            .WithName("GetApps")
            .WithSummary("The apps and web pages a device may open on this PC")
            .Produces<IEnumerable<AppDto>>();

        group.MapGet("/apps/installed", GetInstalled)
            .WithName("GetInstalledApps")
            .WithSummary("The apps of the Start menu, to choose from")
            .Produces<IEnumerable<InstalledAppDto>>()
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapPost("/apps", AddAsync)
            .WithName("AddApp")
            .WithSummary("Let devices open an app or a web page")
            .WithDescription("{ \"target\": \"...\", \"name\": \"OBS\", \"arguments\": \"--startrecording\" }: the target of an app of the Start menu, the full path of a program, " +
                "a shortcut, a script or any other file or folder on this PC, or the address of a web page. Arguments only for a program or a batch file (.exe, .com, .bat, .cmd).")
            .Produces<AppDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/apps/{id}", ChangeAsync)
            .WithName("ChangeApp")
            .WithSummary("Rename an app, or change its arguments; widgets keep it")
            .Produces<AppDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/apps/{id}/icon", SetIconAsync)
            .WithName("SetAppIcon")
            .WithSummary("Give an app a picture of your own in place of its icon")
            .WithDescription($"The body is a PNG of at most {AppIcons.MaxSide} × {AppIcons.MaxSide} px. It works for a web page too.")
            .Produces<AppDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status413PayloadTooLarge);

        group.MapDelete("/apps/{id}/icon", ClearIcon)
            .WithName("ClearAppIcon")
            .WithSummary("Give an app its usual icon back")
            .Produces<AppDto>()
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapDelete("/apps/{id}", Remove)
            .WithName("RemoveApp")
            .WithSummary("Take an app off the list: no device can open it from then on")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static IResult GetInstalled(IAppLauncher launcher)
    {
        try
        {
            return Results.Ok(launcher.Installed().Select(app => new InstalledAppDto(app.Name, app.Target)));
        }
        catch (PlatformException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
    }

    private static async Task<IResult> AddAsync(HttpRequest request, AppList apps, AppIcons icons, IAppLauncher launcher, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<AddAppDto>(request, MaxBodyBytes, "{ \"target\": \"C:\\\\Program Files\\\\App\\\\app.exe\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (TargetOf(body!.Target) is not { } target)
        {
            return Results.BadRequest(new ErrorDto("This is not a full path (like C:\\Windows\\System32\\cmd.exe) or the address of a web page."));
        }

        var kind = AppTarget.KindOf(target);
        if (kind != AppKind.Web && !launcher.Exists(target))
        {
            return Results.BadRequest(new ErrorDto(kind == AppKind.File ? $"There is no {target} on this PC." : "This app is not in the Start menu any more."));
        }

        if (ArgumentsProblem(target, body.Arguments) is { } problem)
        {
            return problem;
        }

        try
        {
            var name = string.IsNullOrWhiteSpace(body.Name) ? NameOf(target, kind, launcher) : body.Name;
            return apps.Add(name, target, body.Arguments) is { } app
                ? Results.Ok(Dto(app, icons, launcher))
                : Results.Conflict(new ErrorDto($"There are {AppList.Max} apps already: remove one first."));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static async Task<IResult> ChangeAsync(string id, HttpRequest request, AppList apps, AppIcons icons, IAppLauncher launcher, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<AppChangeDto>(request, MaxBodyBytes, "{ \"name\": \"OBS\", \"arguments\": \"\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (string.IsNullOrWhiteSpace(body!.Name))
        {
            return Results.BadRequest(new ErrorDto("The app needs a name."));
        }

        if (apps.Find(id) is not { } app)
        {
            return NotFound(id);
        }

        if (ArgumentsProblem(app.Target, body.Arguments) is { } problem)
        {
            return problem;
        }

        try
        {
            return apps.Change(id, body.Name, body.Arguments) is { } changed ? Results.Ok(Dto(changed, icons, launcher)) : NotFound(id);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static async Task<IResult> SetIconAsync(string id, HttpRequest request, AppList apps, AppIcons icons, IAppLauncher launcher, CancellationToken cancellationToken)
    {
        if (apps.Find(id) is not { } app)
        {
            return NotFound(id);
        }

        if (await RequestBody.ReadAsync(request, AppIcons.MaxBytes, cancellationToken) is not { } png)
        {
            return RequestBody.TooLarge(AppIcons.MaxBytes);
        }

        return AppIcons.IsIcon(png)
            ? ChangeIcon(app, icons, launcher, () => icons.SetOwn(id, png))
            : Results.BadRequest(new ErrorDto($"The icon has to be a PNG of at most {AppIcons.MaxSide} × {AppIcons.MaxSide} px."));
    }

    private static IResult ClearIcon(string id, AppList apps, AppIcons icons, IAppLauncher launcher) =>
        apps.Find(id) is { } app ? ChangeIcon(app, icons, launcher, () => icons.ClearOwn(id)) : NotFound(id);

    private static IResult ChangeIcon(SavedApp app, AppIcons icons, IAppLauncher launcher, Action change)
    {
        try
        {
            change();
            return Results.Ok(Dto(app, icons, launcher));
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static IResult Remove(string id, AppList apps, AppIcons icons)
    {
        try
        {
            if (!apps.Remove(id))
            {
                return NotFound(id);
            }

            try
            {
                icons.ClearOwn(id);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // The app is gone; no other gets its id, so a picture left behind shows nowhere.
            }

            return Results.NoContent();
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    /// <summary>What the user typed, pasted or chose: "Copy as path" in Explorer puts the path in quotes, a web address may lack its https.</summary>
    private static string? TargetOf(string? text)
    {
        var target = text?.Trim().Trim('"').Trim();
        if (AppTarget.KindOf(target) is AppKind.StartMenu or AppKind.File)
        {
            return target;
        }

        // A path that is not a full one is not to be taken for an address: "..\notes.txt".
        var address = target is null || target.Contains('\\') ? null : WebAddress.Parse(target)?.AbsoluteUri;
        return AppTarget.KindOf(address) == AppKind.Web ? address : null;
    }

    private static IResult? ArgumentsProblem(string target, string? arguments)
    {
        if (string.IsNullOrWhiteSpace(arguments))
        {
            return null;
        }

        return !AppTarget.TakesArguments(target) ? Results.BadRequest(new ErrorDto("Only a program or a batch file added by its path (.exe, .com, .bat, .cmd) can have arguments."))
            : arguments.Length > AppList.MaxArgumentsLength ? Results.BadRequest(new ErrorDto($"The arguments are longer than {AppList.MaxArgumentsLength} characters."))
            : null;
    }

    private static string NameOf(string target, AppKind? kind, IAppLauncher launcher) => kind switch
    {
        AppKind.Web => new Uri(target).Host,
        AppKind.StartMenu => launcher.Installed().FirstOrDefault(a => a.Target.Equals(target, StringComparison.OrdinalIgnoreCase))?.Name ?? "App",
        _ => FileNameOf(Path.TrimEndingDirectorySeparator(target)),
    };

    /// <summary>Without the extension; ".gitignore" and "C:\" as they are.</summary>
    private static string FileNameOf(string path) =>
        Path.GetFileNameWithoutExtension(path) is { Length: > 0 } name ? name : Path.GetFileName(path) is { Length: > 0 } file ? file : path;

    private static AppDto Dto(SavedApp app, AppIcons icons, IAppLauncher launcher) => new(
        app.Id,
        app.Name,
        ApiNames.Of(app.Kind),
        app.Target,
        app.Arguments,
        AppTarget.TakesArguments(app.Target),
        icons.IdOf(app),
        icons.HasOwn(app.Id),
        app.Kind != AppKind.Web && !launcher.Exists(app.Target));

    private static IResult NotFound(string id) => Results.NotFound(new ErrorDto($"No app with id '{id}'."));
}
