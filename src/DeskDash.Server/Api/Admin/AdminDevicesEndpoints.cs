using System.Text.Json.Serialization;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Devices;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.SignalR;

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
            .WithSummary("A new pairing session (replaces the previous one): the long code for the QR link and the 12-character code to type, with the addresses a phone can reach (network and USB)");

        group.MapDelete("/pairing", CancelCode)
            .WithName("CancelPairingCode")
            .WithSummary("Forget the pairing code")
            .Produces(StatusCodes.Status204NoContent);

        group.MapPost("/browsers/pairing", CreateBrowserCode)
            .WithName("CreateBrowserPairingCode")
            .WithSummary("A new browser pairing code (replaces the previous one): 8 characters, valid 5 minutes, used once; the separate code pool from the phone's");

        group.MapDelete("/browsers/pairing", CancelBrowserCode)
            .WithName("CancelBrowserPairingCode")
            .WithSummary("Forget the browser pairing code")
            .Produces(StatusCodes.Status204NoContent);

        group.MapPost("/certificate", RenewCertificate)
            .WithName("RenewCertificate")
            .WithSummary("Make a new HTTPS certificate: every paired device is unpaired, since it pinned the old one, and has to pair again")
            .Produces<EncryptionDto>()
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPost("/viewer-token", (ClientAccess access) => new ViewerTokenDto(access.ViewerToken))
            .WithName("GetViewerToken")
            .WithSummary("The token the panel and its preview connect with: reads data, runs no action; new at every server start");

        group.MapGet("/devices", GetDevices)
            .WithName("GetDevices")
            .WithSummary("Paired devices, whether each is connected now, and what is wrong with devices.json when it can't be read");

        group.MapPut("/devices/{id}", PutDeviceAsync)
            .WithName("PutDevice")
            .WithSummary("Rename a device and set its dashboard; a connected device is told DashboardsChanged when its name or dashboard changes")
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

    private static PairingCodeDto CreateCode(PairingCodes codes, IServer server, ListenSettings listen, ServerCertificate certificate)
    {
        var session = codes.Create();
        var addresses = SecureNetworkAddresses(server);
        // A phone on a USB cable reaches the server at its own localhost, on the server's port (adb reverse). The panel
        // puts it in the QR code instead of the network ones when "I'm connecting with a USB cable" is ticked.
        var securePort = ServerPort.SecureOf(server) ?? (listen.Override is null ? listen.SecurePort : null);
        var usb = securePort is int port ? $"https://localhost:{port}" : $"http://localhost:{ServerPort.Of(server) ?? listen.Port}";
        // Development lets the app in Expo Go connect over plain HTTP on this port; the QR link tells it so with "dev".
        int? devPort = listen.DevHttp ? ServerPort.Of(server) ?? listen.Port : null;
        return new PairingCodeDto(session.LongCode, session.ManualCode, session.ExpiresAt, addresses, usb, certificate.Fingerprint, certificate.CheckCode, devPort);
    }

    private static IResult CreateBrowserCode(BrowserPairingCodes codes, IServer server, LiveSettings live)
    {
        if (!live.Current.BrowserEnabled)
        {
            return Results.NotFound(new ErrorDto("Browser access is turned off in Settings."));
        }

        var session = codes.Create();
        return Results.Ok(new BrowserPairingCodeDto(BrowserPairingCodes.Format(session.Code), session.ExpiresAt, SecureNetworkAddresses(server)));
    }

    private static IResult CancelBrowserCode(BrowserPairingCodes codes)
    {
        codes.Cancel();
        return Results.NoContent();
    }

    private static IReadOnlyList<string> SecureNetworkAddresses(IServer server)
    {
        var listening = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
        var network = ListenAddresses.Network(listening, ListenAddresses.Lan());
        // Browsers (and phones) connect over HTTPS; plain HTTP addresses only when --urls gives no other.
        var secure = network.Where(a => a.StartsWith("https://", StringComparison.Ordinal)).ToList();
        return secure.Count > 0 ? secure : network;
    }

    /// <summary>
    /// A new certificate, then every device unpaired: each pinned the old certificate, so none could connect anyway,
    /// and unpairing says so in the panel and closes what is open.
    /// </summary>
    private static IResult RenewCertificate(ServerCertificate certificate, DeviceRegistry devices, ConnectedClients clients, IServer server, ListenSettings listen)
    {
        certificate.Renew();
        try
        {
            foreach (var device in devices.All())
            {
                devices.Remove(device.Id);
                clients.Disconnect(device.Id);
            }
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto($"The new certificate is in use, but the devices could not all be unpaired: {ex.Message}"), statusCode: StatusCodes.Status409Conflict);
        }

        return Results.Ok(AdminEndpoints.EncryptionOf(certificate, server, listen));
    }

    private static IResult CancelCode(PairingCodes codes)
    {
        codes.Cancel();
        return Results.NoContent();
    }

    private static AdminDevicesDto GetDevices(DeviceRegistry devices, ConnectedClients clients)
    {
        var connected = clients.All().ToLookup(c => c.DeviceId);
        return new(
            devices.All().Select(d => AdminDeviceDto.From(d, connected[d.Id].FirstOrDefault())).ToList(),
            devices.Path,
            devices.FileError);
    }

    private static async Task<IResult> PutDeviceAsync(
        string id,
        HttpRequest request,
        DeviceRegistry devices,
        DashboardFolder dashboards,
        ConnectedClients clients,
        IHubContext<DeskHub, IDeskClient> hub,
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
            var before = devices.Find(id);
            if (devices.Update(id, body.Name, body.DashboardId) is not { } updated)
            {
                return NotFound(id);
            }

            var renamed = before?.Name != updated.Name;
            if (renamed)
            {
                clients.Rename(id, updated.Name);
            }

            // The phone reads GET /api/devices/me again: it shows the dashboard set here, and its new name.
            if ((renamed || before?.DashboardId != updated.DashboardId) && clients.ConnectionsOf(id) is { Count: > 0 } connections)
            {
                await hub.Clients.Clients(connections).DashboardsChanged();
            }

            return Results.Ok(AdminDeviceDto.From(updated, clients.All().FirstOrDefault(c => c.DeviceId == id)));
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

/// <summary>Response of POST /api/admin/pairing: what the QR code carries, and the code to type by hand.</summary>
/// <param name="Code">The long one-time code in the QR link: base32, 26 characters.</param>
/// <param name="ManualCode">The other one-time code, to type by hand: 12 characters, no 0/O, 1/I or L; e.g. "K7QM4XPA9TRD".</param>
/// <param name="Addresses">Where a phone in the same network reaches the server ("https://192.168.0.102:5268"); may be empty.</param>
/// <param name="UsbAddress">Where a phone on a USB cable reaches it ("https://localhost:5268"), once the cable is set up.</param>
/// <param name="Fingerprint">The certificate's SHA-256, which the phone pins (see EncryptionDto).</param>
/// <param name="CheckCode">Its first characters for people to read: "AB12 CD34 EF56".</param>
/// <param name="DevPort">Development only: the plain HTTP port for the app in Expo Go (Server:DevHttp); null otherwise.</param>
public sealed record PairingCodeDto(
    string Code,
    string ManualCode,
    DateTimeOffset ExpiresAt,
    IReadOnlyList<string> Addresses,
    string UsbAddress,
    string Fingerprint,
    string CheckCode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? DevPort = null);

/// <summary>Response of POST /api/admin/browsers/pairing: the short code to type and where the browser opens.</summary>
/// <param name="Code">8 characters with a hyphen, e.g. "ABCD-EFGH" (case, spaces and hyphens are ignored when entered).</param>
/// <param name="Addresses">Where a browser in the same network reaches the server ("https://192.168.0.102:5268"); may be empty.</param>
public sealed record BrowserPairingCodeDto(string Code, DateTimeOffset ExpiresAt, IReadOnlyList<string> Addresses);

/// <summary>Response of GET /api/admin/devices.</summary>
/// <param name="File">Full path of devices.json.</param>
/// <param name="FileError">Why devices.json can't be read; while set, no device is paired and nothing can be changed.</param>
public sealed record AdminDevicesDto(
    IReadOnlyList<AdminDeviceDto> Devices,
    string File,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FileError);

/// <summary>A paired device, without its token hash.</summary>
/// <param name="Connected">Connected to /hubs/desk now.</param>
/// <param name="Address">Its IP address while connected.</param>
/// <param name="App">Its app's version while connected, when the app gives it.</param>
/// <param name="Protocol">The protocol version of its connection, while connected.</param>
public sealed record AdminDeviceDto(
    string Id,
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? DashboardId,
    DateTimeOffset PairedAt,
    bool Connected,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Address,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? App,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Protocol,
    string Kind = "app")
{
    /// <param name="connection">Its oldest open connection, or null.</param>
    public static AdminDeviceDto From(PairedDevice device, ConnectedClient? connection) =>
        new(device.Id, device.Name, device.DashboardId, device.PairedAt, connection is not null, connection?.Address, connection?.App, connection?.Protocol, ApiNames.Of(device.Kind));
}

/// <summary>Body of PUT /api/admin/devices/{id}; dashboardId null or "" for none.</summary>
public sealed record DeviceChangeDto(string? Name, string? DashboardId);
