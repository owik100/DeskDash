using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Usb;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin: for the admin panel on this computer only (<see cref="AdminGuard"/>). Status, settings.json,
/// dashboard files and paired devices (<see cref="AdminDevicesEndpoints"/>). The phone and other devices use the rest of /api.
/// </summary>
public static class AdminEndpoints
{
    private const int MaxSettingsBytes = 256 * 1024;

    private static readonly JsonDocumentOptions ReadOptions = new()
    {
        CommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    public static IEndpointRouteBuilder MapAdmin(this IEndpointRouteBuilder app)
    {
        // Every endpoint here answers 403 { error } to a request from another computer, host name or without the header.
        var group = app.MapGroup("/api/admin")
            .WithTags("Admin")
            .AddEndpointFilter<AdminGuard>();

        group.MapGet("/status", GetStatus)
            .WithName("GetAdminStatus")
            .WithSummary("Server version, uptime, addresses, connected devices, feature states and dashboard problems");

        group.MapGet("/settings", GetSettings)
            .WithName("GetSettings")
            .WithSummary("The settings in use, how the server runs, and whether it needs a restart");

        group.MapPut("/settings", PutSettingsAsync)
            .WithName("PutSettings")
            .WithSummary("Change settings: checked, written into settings.json (other fields kept) and applied at once; the port after a restart")
            .Produces<AdminSettingsDto>()
            .Produces<ProblemsDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapGet("/network/adapters", GetNetworkAdapters)
            .WithName("GetNetworkAdapters")
            .WithSummary("The network cards Network.Adapter can name: physical ones, and virtual ones while they carry traffic");

        group.MapGet("/lhm/fans", GetLhmFans)
            .WithName("GetLhmFans")
            .WithSummary("The motherboard fans the LibreHardwareMonitor app reports, in its order, for LibreHardwareMonitor.CpuFan");

        group.MapGet("/dashboards", GetDashboards)
            .WithName("GetAdminDashboards")
            .WithSummary("Valid dashboards with their files, and files that are skipped with their problems");

        group.MapPost("/data-folder/open", OpenDataFolder)
            .WithName("OpenDataFolder")
            .WithSummary("Show the server's data folder (settings, devices, dashboards, logs) in this computer's file manager")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPost("/logs/folder/open", OpenLogsFolder)
            .WithName("OpenLogsFolder")
            .WithSummary("Show the folder of the log files in this computer's file manager")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPost("/dashboards/folder/open", OpenDashboardsFolder)
            .WithName("OpenDashboardsFolder")
            .WithSummary("Show the dashboards' folder in this computer's file manager (Explorer)")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/dashboards/{id}", PutDashboardAsync)
            .WithName("PutDashboard")
            .WithSummary("Create or replace a dashboard; every client is told DashboardsChanged")
            .Produces<DashboardSavedDto>()
            .Produces<DashboardSavedDto>(StatusCodes.Status201Created)
            .Produces<ProblemsDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapDelete("/dashboards/{id}", DeleteDashboard)
            .WithName("DeleteDashboard")
            .WithSummary("Delete a dashboard's file; every client is told DashboardsChanged")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPost("/server/stop", StopServer)
            .WithName("StopServer")
            .WithSummary("Stop the server once this answer is sent (the tray's Stop and Restart)")
            .Produces(StatusCodes.Status202Accepted);

        group.MapDevices();
        group.MapLogs();
        group.MapWeather();
        group.MapRates();
        group.MapFeeds();
        group.MapChannels();
        group.MapCalendars();
        group.MapApps();
        group.MapShortcuts();
        group.MapObs();
        group.MapClaude();
        return app;
    }

    private static AdminStatusDto GetStatus(
        IPlatformCapabilities capabilities,
        ConnectedClients clients,
        DashboardFolder dashboards,
        AppPaths paths,
        IServer server,
        UsbForwarder usb,
        ListenSettings listen,
        ServerCertificate certificate,
        TimeProvider time)
    {
        var listening = server.Features.Get<IServerAddressesFeature>()?.Addresses.ToList() ?? [];
        var lan = ListenAddresses.Lan();
        var features = Enum.GetValues<PlatformFeature>()
            .Select(f => (Feature: f, Status: capabilities.GetStatus(f)))
            .Select(f => new FeatureStatusDto(ApiNames.Of(f.Feature), ApiNames.Of(f.Status.State), f.Status.Reason, f.Status.Steps))
            .ToList();

        return new AdminStatusDto(
            ServerInfo.Version,
            ServerInfo.StartedAt,
            (long)(time.GetUtcNow() - ServerInfo.StartedAt).TotalSeconds,
            capabilities.Platform,
            capabilities.IsElevated,
            paths.DataDirectory,
            listening,
            ListenAddresses.Local(listening, lan),
            ListenAddresses.Network(listening, lan),
            clients.All().Select(c => new ConnectedDeviceDto(c.DeviceId, c.Device, c.Address, c.ConnectedAt, c.App, c.Protocol)).ToList(),
            features,
            new DashboardsStatusDto(dashboards.All().Count, Problems(dashboards)),
            UsbStatusOf(usb.Status, ServerPort.ForPhones(server) ?? listen.SecurePort),
            DeskProtocol.Version,
            DeskProtocol.MinVersion,
            EncryptionOf(certificate, server, listen));
    }

    /// <summary>The certificate phones pin, the HTTPS port and whether development lets phones in unencrypted.</summary>
    public static EncryptionDto EncryptionOf(ServerCertificate certificate, IServer server, ListenSettings listen) => new(
        certificate.Fingerprint,
        certificate.CheckCode,
        ServerPort.SecureOf(server) ?? (listen.Override is null ? listen.SecurePort : null),
        listen.DevHttp);

    private static UsbStatusDto UsbStatusOf(UsbStatus status, int port) => new(
        ApiNames.Of(status.State),
        port,
        status.Adb,
        status.Message,
        status.Devices.Select(d => new UsbDeviceDto(d.Serial, d.State, d.Forwarded, d.Error)).ToList(),
        $"adb reverse tcp:{port} tcp:{port}");

    private static IResult StopServer(HttpContext context, IHostApplicationLifetime lifetime, ILoggerFactory loggers)
    {
        loggers.CreateLogger("DeskDash.Server").LogInformation("Stopping: asked through the admin API");
        // After the answer, so the caller learns that it was accepted.
        context.Response.OnCompleted(() =>
        {
            lifetime.StopApplication();
            return Task.CompletedTask;
        });
        return Results.Accepted();
    }

    /// <summary>
    /// Physical cards, and virtual ones (a VPN) only while connected with traffic: Windows lists many silent ones (WAN
    /// miniports, Teredo, 6to4) that would bury the real card. Physical first, then connected, then by name.
    /// </summary>
    private static IReadOnlyList<NetworkAdapterDto> GetNetworkAdapters(NetworkProvider network) =>
        network.Adapters()
            .Where(a => a.IsHardware || (a.IsConnected && (a.BytesReceived > 0 || a.BytesSent > 0)))
            .OrderByDescending(a => a.IsHardware)
            .ThenByDescending(a => a.IsConnected)
            .ThenBy(a => a.Name, StringComparer.OrdinalIgnoreCase)
            .Select(a => new NetworkAdapterDto(a.Id, a.Name, a.Description, a.IsConnected, a.IsHardware))
            .ToList();

    // LhmWebSensors is there on Windows only: elsewhere no fans. In the app's order, not by speed: the panel reads the
    // list again every few seconds, and rows moving under the cursor could make the user pick the wrong fan.
    private static IReadOnlyList<LhmFanDto> GetLhmFans(IServiceProvider services) =>
        (services.GetService<LhmWebSensors>()?.GetFans() ?? [])
            .Select(f => new LhmFanDto(f.Id, f.Name, f.Rpm))
            .ToList();

    private static AdminSettingsDto GetSettings(IConfiguration configuration, LiveSettings live, ListenSettings running, SettingsFile file) =>
        SettingsOf(configuration, live, running, file);

    private static async Task<IResult> PutSettingsAsync(
        HttpRequest request,
        IConfiguration configuration,
        LiveSettings live,
        ListenSettings running,
        SettingsFile file,
        CancellationToken cancellationToken)
    {
        var body = await RequestBody.ReadAsync(request, MaxSettingsBytes, cancellationToken);
        if (body is null)
        {
            return RequestBody.TooLarge(MaxSettingsBytes);
        }

        JsonNode? node;
        try
        {
            node = body.Length == 0 ? null : JsonNode.Parse(body, documentOptions: ReadOptions);
        }
        catch (JsonException ex)
        {
            return Results.BadRequest(new ErrorDto($"The body is not valid JSON: {ex.Message}"));
        }

        if (node is not JsonObject change)
        {
            return Results.BadRequest(new ErrorDto("Send the settings as a JSON object { ... }."));
        }

        var problems = SettingsRules.Validate(change);
        if (problems.Count > 0)
        {
            return Results.BadRequest(new ProblemsDto("The settings have problems; nothing was saved.", problems));
        }

        try
        {
            file.Store.Update(settings => SettingsMerge.Apply(settings, change));
        }
        catch (InvalidDataException ex)
        {
            // Never overwritten: the user may be editing it by hand.
            return Results.Json(new ErrorDto($"{ex.Message} Fix or delete the file, then save again."), statusCode: StatusCodes.Status409Conflict);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto($"{file.Path} can't be written: {ex.Message}"), statusCode: StatusCodes.Status409Conflict);
        }

        // Applied now, not when the file watcher notices: the response already shows the new state.
        (configuration as IConfigurationRoot)?.Reload();
        live.Refresh();
        return Results.Ok(SettingsOf(configuration, live, running, file));
    }

    private static AdminSettingsDto SettingsOf(IConfiguration configuration, LiveSettings live, ListenSettings running, SettingsFile file)
    {
        var current = live.Current;
        var values = new SettingsValuesDto(
            new ServerSettingsDto(current.Port, current.SecurePort),
            new LhmSettingsDto(current.LibreHardwareMonitorDataUrl?.ToString() ?? "", current.CpuFan),
            new DemandSettingsDto(current.HttpLeaseSeconds),
            new UsbSettingsDto(current.UsbAutoForward, current.AdbPath),
            new LogsSettingsDto(current.LogsToFile),
            new NetworkSettingsDto(current.NetworkAdapter, current.PingHost),
            new BrowserSettingsDto(current.BrowserEnabled));

        var restart = running.Override is null && (current.Port != running.Port || current.SecurePort != running.SecurePort);
        return new AdminSettingsDto(
            values,
            new RunningServerDto(running.Port, running.SecurePort, running.Override),
            restart,
            file.Path,
            live.FileError,
            [
                .. live.Problems,
                .. file.OverriddenSettings(configuration).Select(name =>
                    $"{name} is also set by an environment variable or the command line, which wins over settings.json."),
            ]);
    }

    private static AdminDashboardsDto GetDashboards(DashboardFolder folder) => new(
        folder.All().Select(d => new AdminDashboardDto(d.Id, d.Name, d.Profile, d.Pages.Count, folder.FileOf(d.Id) ?? "")).ToList(),
        Problems(folder),
        folder.Path);

    /// <summary>
    /// Only the dashboards' own folder, never a path from the request; made first when it is missing (no dashboards yet),
    /// so the user can put files there.
    /// </summary>
    private static IResult OpenDashboardsFolder(DashboardFolder folder, IFolderOpener opener) => OpenFolder(folder.Path, opener);

    /// <summary>Only the server's own data folder, never a path from the request.</summary>
    private static IResult OpenDataFolder(AppPaths paths, IFolderOpener opener) => OpenFolder(paths.DataDirectory, opener);

    /// <summary>Made first when missing: the log may not have been written to a file yet.</summary>
    private static IResult OpenLogsFolder(AppPaths paths, IFolderOpener opener) => OpenFolder(paths.LogsDirectory, opener);

    private static IResult OpenFolder(string path, IFolderOpener opener)
    {
        try
        {
            Directory.CreateDirectory(path);
            opener.Open(path);
            return Results.NoContent();
        }
        catch (Exception ex) when (ex is PlatformException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static async Task<IResult> PutDashboardAsync(string id, HttpRequest request, DashboardFolder folder, CancellationToken cancellationToken)
    {
        var body = await RequestBody.ReadAsync(request, (int)DashboardFolder.MaxFileBytes, cancellationToken);
        if (body is null)
        {
            return RequestBody.TooLarge(DashboardFolder.MaxFileBytes);
        }

        var read = DashboardJson.Read(body);
        if (read.Dashboard is not { } dashboard)
        {
            return Results.BadRequest(new ProblemsDto("The dashboard has problems; nothing was saved.", read.Errors));
        }

        if (dashboard.Id != id)
        {
            return Results.BadRequest(new ProblemsDto("The dashboard has problems; nothing was saved.",
                [$"id '{dashboard.Id}' in the body does not match '{id}' in the address."]));
        }

        DashboardSaveResult saved;
        try
        {
            saved = folder.Save(dashboard);
        }
        catch (IOException ex)
        {
            // Another program holds the file (an antivirus, an editor): the panel shows why, and the draft stays.
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }

        if (!saved.Saved)
        {
            return Results.BadRequest(new ProblemsDto("The dashboard has problems; nothing was saved.", saved.Errors));
        }

        var result = new DashboardSavedDto(id, saved.File!, saved.Created);
        return saved.Created ? Results.Created($"/api/dashboards/{Uri.EscapeDataString(id)}", result) : Results.Ok(result);
    }

    private static IResult DeleteDashboard(string id, DashboardFolder folder)
    {
        try
        {
            return folder.Delete(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No dashboard with id '{id}'."));
        }
        catch (IOException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static List<DashboardProblemDto> Problems(DashboardFolder folder) =>
        folder.Problems().Select(p => new DashboardProblemDto(p.File, p.Errors)).ToList();
}
