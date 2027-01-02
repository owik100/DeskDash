using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/channels/youtube and /twitch: the channels whose followers a widget can show, added in the panel's editor; /api/admin/youtube:
/// the user's key that YouTube's need, taken but never given back; /api/admin/twitch: the account that Twitch's need.
/// </summary>
public static class AdminChannelsEndpoints
{
    private const int MaxBodyBytes = 8 * 1024;

    public static void MapChannels(this IEndpointRouteBuilder group)
    {
        group.MapGet("/channels/{service}", (string service, ChannelList channels) => channels.All().Where(c => c.Service == service).Select(Dto))
            .WithName("GetChannels")
            .WithSummary("The channels of a service (youtube, twitch) added so far, each with the data key of its numbers")
            .Produces<IEnumerable<ChannelDto>>();

        group.MapPost("/channels/{service}", AddAsync)
            .WithName("AddChannel")
            .WithSummary("Add a channel of a service (youtube, twitch) by its address or its name")
            .WithDescription("{ \"url\": \"youtube.com/@name\" }. The service is asked once, with the saved key or account, whether there is such a channel and what it is called.")
            .Produces<ChannelDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapDelete("/channels/{service}/{id}", Remove)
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

        group.MapGet("/twitch", (ITwitchAccount account) => Dto(account.State))
            .WithName("GetTwitch")
            .WithSummary("Whether a Twitch account is connected, or the code that waits to be confirmed")
            .Produces<TwitchDto>();

        group.MapPost("/twitch", ConnectTwitchAsync)
            .WithName("ConnectTwitch")
            .WithSummary("Get a code to confirm on Twitch, which connects the account")
            .WithDescription("Asks for no permission of the account. The server waits for the user to confirm the code; GET says when they have.")
            .Produces<TwitchDto>()
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapDelete("/twitch", DisconnectTwitchAsync)
            .WithName("DisconnectTwitch")
            .WithSummary("Forget the Twitch account, or the code that waits")
            .Produces<TwitchDto>()
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> AddAsync(string service, HttpRequest request, ChannelList channels, IEnumerable<IChannelSource> sources, CancellationToken cancellationToken)
    {
        if (sources.FirstOrDefault(s => s.Service == service) is not { } source)
        {
            return Results.NotFound(new ErrorDto($"No service called '{service}'."));
        }

        var (body, refusal) = await RequestBody.ReadJsonAsync<AddChannelDto>(request, MaxBodyBytes, "{ \"url\": \"youtube.com/@name\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        try
        {
            if (await source.FindAsync(body!.Url ?? "", cancellationToken) is not { } found)
            {
                return Results.BadRequest(new ErrorDto(service == "twitch"
                    ? "There is no such Twitch channel. Type its name, or the address of its page, such as twitch.tv/name."
                    : "There is no such YouTube channel. Type the address of its page, such as youtube.com/@name, or its @name."));
            }

            return channels.Add(service, found) is { } channel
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

    private static IResult Remove(string service, string id, ChannelList channels)
    {
        try
        {
            return channels.Find(id)?.Service == service && channels.Remove(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No channel with id '{id}' there."));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static async Task<IResult> SaveKeyAsync(HttpRequest request, YouTubeKeyStore store, IYouTubeKeyCheck youTube, ChannelProvider provider, CancellationToken cancellationToken)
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
                await youTube.CheckKeyAsync(key, cancellationToken);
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

    private static async Task<IResult> ConnectTwitchAsync(ITwitchAccount account, ChannelProvider provider, CancellationToken cancellationToken)
    {
        try
        {
            return Results.Ok(Dto(await account.ConnectAsync(provider.RetryFailed, cancellationToken)));
        }
        catch (ChannelException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
    }

    private static async Task<IResult> DisconnectTwitchAsync(ITwitchAccount account, CancellationToken cancellationToken)
    {
        try
        {
            await account.DisconnectAsync(cancellationToken);
            return Results.Ok(Dto(account.State));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static TwitchDto Dto(TwitchState state) => new(state.Connected, state.Code?.Code, state.Code?.Url.AbsoluteUri, state.Problem);

    private static ChannelDto Dto(Channel channel) => new(channel.Id, channel.Name, channel.Service, channel.Key);
}
