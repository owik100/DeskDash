using DeskDash.Core.Catalog;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.AspNetCore.Mvc;

namespace DeskDash.Server.Api;

/// <summary>
/// Catalog and current values. Values come from the data store, never straight from the hardware.
/// </summary>
[ApiController]
[Route("api")]
public sealed class DataController : ControllerBase
{
    private readonly IDataStore _store;
    private readonly CatalogService _catalog;
    private readonly IPlatformCapabilities _capabilities;
    private readonly TimeProvider _time;
    private readonly DemandTracker _demand;

    public DataController(IDataStore store, CatalogService catalog, IPlatformCapabilities capabilities, TimeProvider time, DemandTracker demand)
    {
        _demand = demand;
        _store = store;
        _catalog = catalog;
        _capabilities = capabilities;
        _time = time;
    }

    /// <summary>Keys and actions this machine offers, with their state (available / needsSetup / unsupported).</summary>
    [HttpGet("catalog")]
    public CatalogResponse GetCatalog() =>
        new(
            _capabilities.Platform,
            _catalog.GetKeys().Select(CatalogKeyDto.From).ToList(),
            _catalog.GetActions().Select(CatalogActionDto.From).ToList());

    /// <summary>
    /// Current values of the keys. <paramref name="keys"/> is a comma-separated list of keys and patterns
    /// ("cpu.usage,audio.*"); the parameter can also be repeated.
    /// </summary>
    [HttpGet("data")]
    public ActionResult<DataResponse> GetData([FromQuery] string?[]? keys)
    {
        // "?keys=" binds as [null], so empty entries are skipped before splitting.
        var patterns = (keys ?? [])
            .OfType<string>()
            .SelectMany(k => k.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            .Distinct(StringComparer.Ordinal)
            .ToList();

        if (patterns.Count == 0)
        {
            return BadRequest("Query parameter 'keys' is required, e.g. ?keys=cpu.usage,audio.*");
        }

        var invalid = patterns.Where(p => !DataKeys.IsValidPattern(p)).ToList();
        if (invalid.Count > 0)
        {
            return BadRequest($"Invalid keys: {string.Join(", ", invalid)}");
        }

        // Asking keeps on-demand sources running for the lease time (30 s); a client that polls keeps them alive.
        // A source that was asleep starts now: its first answer can be null or stale until it has read once.
        _demand.Lease(patterns);

        var values = _store.Snapshot(patterns);
        var unknown = patterns.Where(p => !values.Keys.Any(k => DataKeys.Matches(p, k))).ToList();

        return new DataResponse(
            _time.GetUtcNow().ToUnixTimeSeconds(),
            values.ToDictionary(kv => kv.Key, kv => DataValueDto.From(kv.Value)),
            unknown.Count > 0 ? unknown : null);
    }
}
