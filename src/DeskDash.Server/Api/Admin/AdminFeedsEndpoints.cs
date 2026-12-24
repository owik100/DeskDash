using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;

namespace DeskDash.Server.Api.Admin;

/// <summary>/api/admin/feeds: the news feeds a widget can show, added by their address in the panel's editor.</summary>
public static class AdminFeedsEndpoints
{
    private const int MaxBodyBytes = 8 * 1024;
    private const int MaxUrlLength = 2000;

    public static void MapFeeds(this IEndpointRouteBuilder group)
    {
        group.MapGet("/feeds", (FeedList feeds) => feeds.All().Select(Dto))
            .WithName("GetFeeds")
            .WithSummary("The feeds added so far, each with the data key of its items")
            .Produces<IEnumerable<FeedDto>>();

        group.MapPost("/feeds", AddAsync)
            .WithName("AddFeed")
            .WithSummary("Add a feed by its address, or by the address of a web page that names one")
            .WithDescription("{ \"url\": \"example.com\" }: https unless it says http. The feed is read once, to see that it is one and what it is called.")
            .Produces<FeedDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapDelete("/feeds/{id}", Remove)
            .WithName("RemoveFeed")
            .WithSummary("Forget a feed; a widget that shows it has nothing new from then on")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> AddAsync(HttpRequest request, FeedList feeds, IFeedSource source, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<AddFeedDto>(request, MaxBodyBytes, "{ \"url\": \"https://example.com/feed\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (Address(body!.Url) is not { } address)
        {
            return Results.BadRequest(new ErrorDto("This is not the address of a web page or a feed."));
        }

        try
        {
            var found = await source.FindAsync(address, cancellationToken);
            return feeds.Add(found.Address, found.Title) is { } feed
                ? Results.Ok(Dto(feed))
                : Results.Conflict(new ErrorDto($"There are {FeedList.Max} feeds already: remove one first."));
        }
        catch (FeedException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static IResult Remove(string id, FeedList feeds)
    {
        try
        {
            return feeds.Remove(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No feed with id '{id}'."));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    /// <summary>What the user typed as a web address: "example.com" gets its https; null for anything else.</summary>
    private static Uri? Address(string? text)
    {
        var url = text?.Trim() ?? "";
        // The links on some pages.
        if (url.StartsWith("feed:", StringComparison.OrdinalIgnoreCase))
        {
            url = url["feed:".Length..].TrimStart('/');
        }

        if (url.Length is 0 or > MaxUrlLength || url.Any(char.IsWhiteSpace))
        {
            return null;
        }

        return Uri.TryCreate(url.Contains("://") ? url : $"https://{url}", UriKind.Absolute, out var address) &&
            (address.Scheme == Uri.UriSchemeHttp || address.Scheme == Uri.UriSchemeHttps) && (address.Host.Contains('.') || address.IsLoopback)
                ? address
                : null;
    }

    private static FeedDto Dto(Feed feed) => new(feed.Id, feed.Name, feed.Url, feed.Key);
}
