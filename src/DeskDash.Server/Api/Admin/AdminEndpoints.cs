using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Platform;
using DeskDash.Core.Settings;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin: for the admin panel on this computer only (<see cref="AdminGuard"/>). Status, settings.json and
/// dashboard files. The phone and other devices use the rest of /api.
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
            .WithSummary("The user's settings.json as it is ({} when there is none)")
            .Produces<JsonObject>()
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/settings", PutSettingsAsync)
            .WithName("PutSettings")
            .WithSummary("Replace settings.json; known settings are checked first")
            .Produces<SettingsSavedDto>()
            .Produces<ProblemsDto>(StatusCodes.Status400BadRequest);

        group.MapGet("/dashboards", GetDashboards)
            .WithName("GetAdminDashboards")
            .WithSummary("Valid dashboards with their files, and files that are skipped with their problems");

        group.MapPut("/dashboards/{id}", PutDashboardAsync)
            .WithName("PutDashboard")
            .WithSummary("Create or replace a dashboard; every client is told DashboardsChanged")
            .Produces<DashboardSavedDto>()
            .Produces<DashboardSavedDto>(StatusCodes.Status201Created)
            .Produces<ProblemsDto>(StatusCodes.Status400BadRequest);

        group.MapDelete("/dashboards/{id}", DeleteDashboard)
            .WithName("DeleteDashboard")
            .WithSummary("Delete a dashboard's file; every client is told DashboardsChanged")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound);

        return app;
    }

    private static AdminStatusDto GetStatus(
        IPlatformCapabilities capabilities,
        ConnectedClients clients,
        DashboardFolder dashboards,
        AppPaths paths,
        IServer server,
        TimeProvider time)
    {
        var features = Enum.GetValues<PlatformFeature>()
            .Select(f => (Feature: f, Status: capabilities.GetStatus(f)))
            .Select(f => new FeatureStatusDto(ApiNames.Of(f.Feature), ApiNames.Of(f.Status.State), f.Status.Reason))
            .ToList();

        return new AdminStatusDto(
            ServerInfo.Version,
            ServerInfo.StartedAt,
            (long)(time.GetUtcNow() - ServerInfo.StartedAt).TotalSeconds,
            capabilities.Platform,
            capabilities.IsElevated,
            paths.DataDirectory,
            server.Features.Get<IServerAddressesFeature>()?.Addresses.ToList() ?? [],
            clients.All().Select(c => new ConnectedDeviceDto(c.Device, c.Address, c.ConnectedAt)).ToList(),
            features,
            new DashboardsStatusDto(dashboards.All().Count, Problems(dashboards)));
    }

    private static IResult GetSettings(SettingsStore store)
    {
        try
        {
            return Results.Ok(store.Read());
        }
        catch (InvalidDataException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static async Task<IResult> PutSettingsAsync(HttpRequest request, SettingsStore store, CancellationToken cancellationToken)
    {
        var body = await ReadBodyAsync(request, MaxSettingsBytes, cancellationToken);
        if (body is null)
        {
            return TooLarge(MaxSettingsBytes);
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

        if (node is not JsonObject settings)
        {
            return Results.BadRequest(new ErrorDto("Send the settings as a JSON object { ... }."));
        }

        var problems = SettingsRules.Validate(settings);
        if (problems.Count > 0)
        {
            return Results.BadRequest(new ProblemsDto("The settings have problems; nothing was saved.", problems));
        }

        store.Write(settings);
        return Results.Ok(new SettingsSavedDto(settings, RestartRequired: true));
    }

    private static AdminDashboardsDto GetDashboards(DashboardFolder folder) => new(
        folder.All().Select(d => new AdminDashboardDto(d.Id, d.Name, d.Profile, d.Pages.Count, folder.FileOf(d.Id) ?? "")).ToList(),
        Problems(folder));

    private static async Task<IResult> PutDashboardAsync(string id, HttpRequest request, DashboardFolder folder, CancellationToken cancellationToken)
    {
        var body = await ReadBodyAsync(request, (int)DashboardFolder.MaxFileBytes, cancellationToken);
        if (body is null)
        {
            return TooLarge(DashboardFolder.MaxFileBytes);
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

        var saved = folder.Save(dashboard);
        if (!saved.Saved)
        {
            return Results.BadRequest(new ProblemsDto("The dashboard has problems; nothing was saved.", saved.Errors));
        }

        var result = new DashboardSavedDto(id, saved.File!, saved.Created);
        return saved.Created ? Results.Created($"/api/dashboards/{Uri.EscapeDataString(id)}", result) : Results.Ok(result);
    }

    private static IResult DeleteDashboard(string id, DashboardFolder folder) =>
        folder.Delete(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No dashboard with id '{id}'."));

    private static List<DashboardProblemDto> Problems(DashboardFolder folder) =>
        folder.Problems().Select(p => new DashboardProblemDto(p.File, p.Errors)).ToList();

    /// <summary>The whole body, or null when it is larger than <paramref name="maxBytes"/>.</summary>
    private static async Task<byte[]?> ReadBodyAsync(HttpRequest request, int maxBytes, CancellationToken cancellationToken)
    {
        if (request.ContentLength > maxBytes)
        {
            return null;
        }

        using var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int read;
        while ((read = await request.Body.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > maxBytes)
            {
                return null;
            }

            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }

    private static IResult TooLarge(long maxBytes) =>
        Results.Json(new ErrorDto($"The body is larger than {maxBytes} bytes."), statusCode: StatusCodes.Status413PayloadTooLarge);
}
