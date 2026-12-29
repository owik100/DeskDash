using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;

namespace DeskDash.Server.Api.Admin;

/// <summary>/api/admin/obs: how to reach OBS on this computer, and how that goes. Its password is taken but never given back.</summary>
public static class AdminObsEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;

    public static void MapObs(this IEndpointRouteBuilder group)
    {
        group.MapGet("/obs", StateAsync)
            .WithName("GetObs")
            .WithSummary("The port of OBS, whether its password is saved, and whether OBS answers now")
            .Produces<ObsDto>();

        group.MapPut("/obs", SaveAsync)
            .WithName("SaveObs")
            .WithSummary("Set the port and password of OBS, and connect to it")
            .WithDescription("{ \"port\": 4455, \"password\": \"...\" }, both as in OBS under Tools → WebSocket Server Settings. Without \"password\" the saved one stays; \"\" removes it.")
            .Produces<ObsDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> SaveAsync(HttpRequest request, ObsAccessStore store, IObsController obs, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<ObsChangeDto>(request, MaxBodyBytes, "{ \"port\": 4455, \"password\": \"...\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (body!.Port is not (> 0 and <= ushort.MaxValue))
        {
            return Results.BadRequest(new ErrorDto("The port must be a number from 1 to 65535."));
        }

        try
        {
            store.Save(body.Port, body.Password);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }

        return await StateAsync(store, obs, cancellationToken);
    }

    private static async Task<IResult> StateAsync(ObsAccessStore store, IObsController obs, CancellationToken cancellationToken)
    {
        var access = store.Current;
        ObsDto Dto(string state, string? message = null) => new(access.Port, access.Password is not null, state, message);
        try
        {
            await obs.GetStatusAsync(cancellationToken);
            return Results.Ok(Dto("ready"));
        }
        catch (ObsException ex)
        {
            return Results.Ok(Dto(ObsProvider.StateOf(ex.Problem), ex.Message));
        }
        catch (PlatformException ex)
        {
            return Results.Ok(Dto("setup", ex.Message));
        }
    }
}
