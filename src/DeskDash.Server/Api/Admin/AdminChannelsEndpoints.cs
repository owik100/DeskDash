using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/channels: the channels whose followers a widget can show, added in the panel's editor; /api/admin/youtube:
/// the user's key they need. The key is taken but never given back.
/// </summary>
public static class AdminChannelsEndpoints
{
    private const int MaxBodyBytes = 8 * 1024;

    public static void MapChannels(this IEndpointRouteBuilder group)
    {
        group.MapGet("/channels", (ChannelList channels) => channels.All().Select(Dto))
            .WithName("GetChannels")
            .WithSummary("The channels added so far, each with the data key of its numbers")
            .Produces<IEnumerable<ChannelDto>>();

        group.MapPost("/channels", AddAsync)
            .WithName("AddChannel")
            .WithSummary("Add a YouTube channel by its address or its @name")
            .WithDescription("{ \"url\": \"youtube.com/@name\" }. YouTube is asked once, with the saved key, whether there is such a channel and what it is called.")
            .Produces<ChannelDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapDelete("/channels/{id}", Remove)
            .WithName("RemoveChannel")
            .WithSummary("Forget a channel; a widget that shows it has nothing new from then on")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapGet("/youtube", (YouTubeKeyStore store) => new YouTubeDto(store.Current is not null))
            .WithName("GetYouTube")
            .WithSummary("Whether a key of the YouTube Data API is saved")
            .Produces<YouTubeDto>();

        group.MapPut("/youtube", SaveKeyAsync)
            .WithName("SaveYouTube")
            .WithSummary("Save the key of the YouTube Data API, once YouTube takes it")
            .WithDescription("{ \"key\": \"...\" }; \"\" removes the saved one. A key YouTube refuses is not saved.")
            .Produces<YouTubeDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);
    }

    private static async Task<IResult> AddAsync(HttpRequest request, ChannelList channels, IChannelSource source, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<AddChannelDto>(request, MaxBodyBytes, "{ \"url\": \"youtube.com/@name\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        try
        {
            if (await source.FindAsync(body!.Url ?? "", cancellationToken) is not { } found)
            {
                return Results.BadRequest(new ErrorDto("There is no such YouTube channel. Type the address of its page, such as youtube.com/@name, or its @name."));
            }

            return channels.Add(source.Service, found) is { } channel
                ? Results.Ok(Dto(channel))
                : Results.Conflict(new ErrorDto($"There are {ChannelList.Max} channels already: remove one first."));
        }
        catch (ChannelException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static IResult Remove(string id, ChannelList channels)
    {
        try
        {
            return channels.Remove(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No channel with id '{id}'."));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static async Task<IResult> SaveKeyAsync(HttpRequest request, YouTubeKeyStore store, IChannelSource source, ChannelProvider provider, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<YouTubeChangeDto>(request, MaxBodyBytes, "{ \"key\": \"...\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        var key = body!.Key?.Trim();
        if (key is null || (key.Length > 0 && !YouTubeKeyStore.IsKey(key)))
        {
            return Results.BadRequest(new ErrorDto("This is not a YouTube API key: it has no spaces or special letters."));
        }

        try
        {
            if (key.Length > 0)
            {
                await source.CheckKeyAsync(key, cancellationToken);
            }

            store.Save(key.Length > 0 ? key : null);
            provider.RetryFailed();
            return Results.Ok(new YouTubeDto(key.Length > 0));
        }
        catch (ChannelException ex)
        {
            return Results.Json(new ErrorDto($"The YouTube key was not saved. {ex.Message}"), statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static ChannelDto Dto(Channel channel) => new(channel.Id, channel.Name, channel.Service, channel.Key);
}
