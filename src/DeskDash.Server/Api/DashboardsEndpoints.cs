using DeskDash.Core.Dashboards;

namespace DeskDash.Server.Api;

/// <summary>
/// GET /api/dashboards: the list; GET /api/dashboards/{id}: one dashboard with its pages and widgets. Read from the
/// dashboard folder (setting "Dashboards:Path"), so an edited file shows up without a restart.
/// </summary>
public static class DashboardsEndpoints
{
    public static IEndpointRouteBuilder MapDashboards(this IEndpointRouteBuilder app)
    {
        // Paired devices and the admin panel only (DeviceAccessFilter); 401 { error, code: "notPaired" } otherwise.
        var group = app.MapGroup("/api/dashboards")
            .WithTags("Dashboards")
            .AddEndpointFilter(DeviceAccessFilter.Reading(app.ServiceProvider));

        group.MapGet("/", (DashboardFolder folder) => folder.All().Select(DashboardSummaryDto.From).ToList())
            .WithName("GetDashboards")
            .WithSummary("List the dashboards")
            .WithDescription("Valid dashboards only, sorted by name; files with problems are skipped and logged by the server.");

        group.MapGet("/{id}", (string id, DashboardFolder folder) =>
                folder.Find(id) is { } dashboard
                    ? Results.Ok(dashboard)
                    : Results.NotFound(new ErrorDto($"No dashboard with id '{id}'.")))
            .WithName("GetDashboard")
            .WithSummary("Get one dashboard: pages, widgets, their data keys and actions")
            .Produces<Dashboard>()
            .Produces<ErrorDto>(StatusCodes.Status404NotFound);

        return app;
    }
}

/// <summary>An entry of GET /api/dashboards: { "id": "pc-monitoring", "name": "PC Monitoring", "profile": "phone-portrait", "pages": 2 }.</summary>
public sealed record DashboardSummaryDto(string Id, string Name, string Profile, int Pages)
{
    public static DashboardSummaryDto From(Dashboard dashboard) => new(dashboard.Id, dashboard.Name, dashboard.Profile, dashboard.Pages.Count);
}
