using DeskDash.Core.Providers;
using Microsoft.Net.Http.Headers;

namespace DeskDash.Server.Api;

/// <summary>GET /api/media/art/{id}: the cover of a track, by the id in media.now's "art".</summary>
public static class MediaEndpoints
{
    public static IEndpointRouteBuilder MapMedia(this IEndpointRouteBuilder app)
    {
        // No token: the admin panel's preview shows covers with a plain image tag, which cannot send one. The id is the
        // key instead: a keyed hash only clients given media.now learn (see MediaArtCache), for one of the last few
        // covers only.
        app.MapGet("/api/media/art/{id}", GetArt)
            .WithTags("Data")
            .WithName("GetMediaArt")
            .WithSummary("The cover of what plays now")
            .WithDescription("id: media.now's \"art\". Only the last few covers are kept: 404 for an older or unknown one.")
            .Produces(StatusCodes.Status200OK, contentType: "image/png")
            .Produces(StatusCodes.Status404NotFound);

        return app;
    }

    private static IResult GetArt(string id, MediaArtCache arts, HttpResponse response)
    {
        if (!MediaArtCache.IsId(id) || arts.Get(id) is not { } art)
        {
            return Results.NotFound();
        }

        // The same id is always the same picture: the phone keeps it and never asks again.
        response.Headers[HeaderNames.CacheControl] = "private, max-age=31536000, immutable";
        return Results.Bytes(art.Bytes, art.ContentType);
    }
}
