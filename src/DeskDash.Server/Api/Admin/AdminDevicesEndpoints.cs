using System.Text.Json.Serialization;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Devices;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/pairing and /api/admin/devices: the code a new device pairs with, and the paired devices (rename,
/// dashboard, unpair). Part of <see cref="AdminEndpoints"/>, behind the same <see cref="AdminGuard"/>.
/// </summary>
public static class AdminDevicesEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;

    public static RouteGroupBuilder MapDevices(this RouteGroupBuilder group)
    {
        group.MapPost("/pairing", CreateCode)
            .WithName("CreatePairingCode")
            .WithSummary("A new one-time pairing code (replaces the previous one) with the addresses a phone can reach");

        group.MapDelete("/pairing", CancelCode)
            .WithName("CancelPairingCode")
            .WithSummary("Forget the pairing code")
            .Produces(StatusCodes.Status204NoContent);

        group.MapPost("/viewer-token", (ClientAccess access) => new ViewerTokenDto(access.ViewerToken))
            .WithName("GetViewerToken")
            .WithSummary("The token the panel and its preview connect with: reads data, runs no action; new at every server start");

        group.MapGet("/devices", GetDevices)
            .WithName("GetDevices")
            .WithSummary("Paired devices, and what is wrong with devices.json when it can't be read");

        group.MapPut("/devices/{id}", PutDeviceAsync)
            .WithName("PutDevice")
            .WithSummary("Rename a device and set its dashboard")
            .Produces<AdminDeviceDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapDelete("/devices/{id}", DeleteDevice)
            .WithName("DeleteDevice")
            .WithSummary("Unpair a device: its token stops working and its connections are closed")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        return group;
    }

    private static PairingCodeDto CreateCode(PairingCodes codes, IServer server)
    {
        var code = codes.Create();
        var listening = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
        return new PairingCodeDto(code.Code, code.ExpiresAt, ListenAddresses.Network(listening, ListenAddresses.Lan()));
    }

    private static IResult CancelCode(PairingCodes codes)
    {
        codes.Cancel();
        return Results.NoContent();
    }

    private static AdminDevicesDto GetDevices(DeviceRegistry devices) =>
        new(devices.All().Select(AdminDeviceDto.From).ToList(), devices.Path, devices.FileError);

    private static async Task<IResult> PutDeviceAsync(
        string id,
        HttpRequest request,
        DeviceRegistry devices,
        DashboardFolder dashboards,
        CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<DeviceChangeDto>(request, MaxBodyBytes, "{ \"name\": \"Pixel 7\", \"dashboardId\": \"pc-monitoring\" }", cancellationToken);
        if (body is null)
        {
            return refusal!;
        }

        if (string.IsNullOrWhiteSpace(body.Name))
        {
            return Results.BadRequest(new ErrorDto("The device needs a name."));
        }

        if (!string.IsNullOrWhiteSpace(body.DashboardId) && dashboards.Find(body.DashboardId) is null)
        {
            return Results.BadRequest(new ErrorDto($"No dashboard with id '{body.DashboardId}'."));
        }

        try
        {
            return devices.Update(id, body.Name, body.DashboardId) is { } updated
                ? Results.Ok(AdminDeviceDto.From(updated))
                : NotFound(id);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static IResult DeleteDevice(string id, DeviceRegistry devices, ConnectedClients clients)
    {
        try
        {
            if (!devices.Remove(id))
            {
                return NotFound(id);
            }

            // Its next request would be refused anyway; this ends what is already open.
            clients.Disconnect(id);
            return Results.NoContent();
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static IResult NotFound(string id) => Results.NotFound(new ErrorDto($"No paired device with id '{id}'."));
}

/// <summary>Response of POST /api/admin/viewer-token.</summary>
public sealed record ViewerTokenDto(string Token);

/// <summary>Response of POST /api/admin/pairing: what the QR code carries.</summary>
/// <param name="Addresses">Where a phone in the same network reaches the server ("http://192.168.0.102:5267"); may be empty.</param>
public sealed record PairingCodeDto(string Code, DateTimeOffset ExpiresAt, IReadOnlyList<string> Addresses);

/// <summary>Response of GET /api/admin/devices.</summary>
/// <param name="File">Full path of devices.json.</param>
/// <param name="FileError">Why devices.json can't be read; while set, no device is paired and nothing can be changed.</param>
public sealed record AdminDevicesDto(
    IReadOnlyList<AdminDeviceDto> Devices,
    string File,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FileError);

/// <summary>A paired device, without its token hash.</summary>
public sealed record AdminDeviceDto(
    string Id,
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? DashboardId,
    DateTimeOffset PairedAt)
{
    public static AdminDeviceDto From(PairedDevice device) => new(device.Id, device.Name, device.DashboardId, device.PairedAt);
}

/// <summary>Body of PUT /api/admin/devices/{id}; dashboardId null or "" for none.</summary>
public sealed record DeviceChangeDto(string? Name, string? DashboardId);
