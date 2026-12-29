using DeskDash.Core.Providers;
using Microsoft.Net.Http.Headers;

namespace DeskDash.Server.Api;

/// <summary>GET /api/apps/icon/{id}: the icon of an app that can be opened, by the id in apps.list's "icon".</summary>
public static class AppIconsEndpoints
{
    public static IEndpointRouteBuilder MapAppIcons(this IEndpointRouteBuilder app)
    {
        // No token, as for covers (MediaEndpoints): the id is the key, a keyed hash only clients given apps.list learn.
        app.MapGet("/api/apps/icon/{id}", GetIcon)
            .WithTags("Data")
            .WithName("GetAppIcon")
            .WithSummary("The icon of an app that can be opened on the PC")
            .WithDescription("id: \"icon\" of an app in apps.list. It changes when the server restarts.")
            .Produces(StatusCodes.Status200OK, contentType: "image/png")
            .Produces(StatusCodes.Status404NotFound);
        return app;
    }

    private static IResult GetIcon(string id, AppIcons icons, HttpResponse response)
    {
        if (icons.Get(id) is not { } icon)
        {
            return Results.NotFound();
        }

        response.Headers[HeaderNames.CacheControl] = "private, max-age=31536000, immutable";
        return Results.Bytes(icon.Bytes, icon.ContentType);
    }
}
