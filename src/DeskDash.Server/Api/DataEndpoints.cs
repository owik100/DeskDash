using DeskDash.Core.Catalog;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;

namespace DeskDash.Server.Api;

/// <summary>
/// GET /api/catalog: keys and actions this machine offers. GET /api/data: current values. Values come from the
/// data store, never straight from the hardware.
/// </summary>
public static class DataEndpoints
{
    public static IEndpointRouteBuilder MapDataApi(this IEndpointRouteBuilder app)
    {
        // Paired devices and the admin panel only (DeviceAccessFilter); 401 { error, code: "notPaired" } otherwise.
        var group = app.MapGroup("/api")
            .WithTags("Data")
            .AddEndpointFilter(DeviceAccessFilter.Reading(app.ServiceProvider));

        group.MapGet("/catalog", GetCatalog)
            .WithName("GetCatalog")
            .WithSummary("Keys and actions this machine offers")
            .WithDescription("Each with its state: available, needsSetup (with the reason) or unsupported.");

        group.MapGet("/data", GetData)
            .WithName("GetData")
            .WithSummary("Current values of keys")
            .WithDescription(
                "keys: comma-separated keys and patterns (\"cpu.usage,audio.*\"); the parameter can also be repeated. " +
                "Asking keeps on-demand sources running for the lease time (30 s), so a client that polls keeps them alive.")
            .Produces<DataResponse>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest);

        return app;
    }

    private static CatalogResponse GetCatalog(CatalogService catalog, IPlatformCapabilities capabilities) => new(
        capabilities.Platform,
        catalog.GetKeys().Select(CatalogKeyDto.From).ToList(),
        catalog.GetActions().Select(CatalogActionDto.From).ToList());

    private static IResult GetData(HttpRequest request, IDataStore store, DemandTracker demand, TimeProvider time)
    {
        // Read from the query as it is: "?keys=" is one empty entry, which is skipped like a missing parameter.
        var patterns = request.Query["keys"]
            .OfType<string>()
            .SelectMany(k => k.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            .Distinct(StringComparer.Ordinal)
            .ToList();

        if (patterns.Count == 0)
        {
            return Results.BadRequest(new ErrorDto("Query parameter 'keys' is required, e.g. ?keys=cpu.usage,audio.*"));
        }

        var invalid = patterns.Where(p => !DataKeys.IsValidPattern(p)).ToList();
        if (invalid.Count > 0)
        {
            return Results.BadRequest(new ErrorDto($"Invalid keys: {string.Join(", ", invalid)}"));
        }

        // A source that was asleep starts now: its first answer can be null or stale until it has read once.
        demand.Lease(patterns);

        var values = store.Snapshot(patterns);
        var unknown = patterns.Where(p => !values.Keys.Any(k => DataKeys.Matches(p, k))).ToList();

        return Results.Ok(new DataResponse(
            time.GetUtcNow().ToUnixTimeSeconds(),
            values.ToDictionary(kv => kv.Key, kv => DataValueDto.From(kv.Value)),
            unknown.Count > 0 ? unknown : null));
    }
}
