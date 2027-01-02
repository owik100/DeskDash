using DeskDash.Core.Devices;
using DeskDash.Server.Transports.SignalR;

namespace DeskDash.Server.Api;

/// <summary>
/// /api/devices/me: the paired device asking. GET: what the server knows about it, e.g. its dashboard. DELETE: it
/// unpairs itself ("Unpair" on the phone), as Unpair in the admin panel does.
/// </summary>
public static class DevicesEndpoints
{
    public static IEndpointRouteBuilder MapDevices(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/devices/me", (HttpContext context) =>
                DeviceAccessFilter.IdentityOf(context)?.Device is { } device
                    ? Results.Ok(new DeviceInfoDto(device.Id, device.Name, device.DashboardId, device.StrongActions, device.AnswersAgents, device.ApprovesAgents, device.ControlsMouse))
                    : Results.NotFound(new ErrorDto("Only a paired device has this: send its token.")))
            .WithTags("Devices")
            .WithName("GetOwnDevice")
            .WithSummary("The paired device asking: its id, name and the dashboard set for it in the admin panel")
            .WithDescription("dashboardId is left out when the panel sets none: the device shows the one it chooses. " +
                "strongActions: whether it may open programs, press keyboard shortcuts and control OBS on the PC; answersAgents: whether it may answer the questions of the AI programs on it; approvesAgents: whether it may allow what they want to do; controlsMouse: whether it may move the PC's pointer and click. When the panel changes any of these, the device's " +
                "connections get DashboardsChanged.")
            .AddEndpointFilter(DeviceAccessFilter.Reading(app.ServiceProvider))
            .Produces<DeviceInfoDto>()
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<AccessRefusedDto>(StatusCodes.Status401Unauthorized);

        app.MapDelete("/api/devices/me", UnpairSelf)
            .WithTags("Devices")
            .WithName("UnpairOwnDevice")
            .WithSummary("The paired device or browser asking unpairs itself: its token stops working and its connections are closed")
            .AddEndpointFilter(DeviceAccessFilter.Reading(app.ServiceProvider))
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<AccessRefusedDto>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
        return app;
    }

    private static IResult UnpairSelf(HttpContext context, HttpResponse response, DeviceRegistry devices, ConnectedClients clients)
    {
        if (DeviceAccessFilter.IdentityOf(context)?.Device is not { } device)
        {
            return Results.NotFound(new ErrorDto("Only a paired device can unpair itself: send its token."));
        }

        try
        {
            devices.Remove(device.Id);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }

        clients.Disconnect(device.Id);
        if (device.Kind == DeviceKind.Browser)
        {
            BrowserSession.ClearCookie(response);
        }

        return Results.NoContent();
    }
}

/// <summary>Response of GET /api/devices/me.</summary>
public sealed record DeviceInfoDto(
    string Id,
    string Name,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? DashboardId,
    bool StrongActions,
    bool AnswersAgents,
    bool ApprovesAgents,
    bool ControlsMouse);
