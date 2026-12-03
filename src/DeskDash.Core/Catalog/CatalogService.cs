using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Catalog;

/// <summary>A data key as shown in the catalog, with its state on this machine.</summary>
public sealed record CatalogKey(DataKeyInfo Info, CapabilityStatus Status);

/// <summary>
/// What this machine offers: every registered key with its state (available / needsSetup / unsupported).
/// Actions join in phase 1a step 4.
/// </summary>
public sealed class CatalogService
{
    private readonly IDataStore _store;
    private readonly IPlatformCapabilities _capabilities;

    public CatalogService(IDataStore store, IPlatformCapabilities capabilities)
    {
        _store = store;
        _capabilities = capabilities;
    }

    public IReadOnlyList<CatalogKey> GetKeys() =>
        _store.Keys
            .Select(info => new CatalogKey(info, info.Feature is { } feature ? _capabilities.GetStatus(feature) : CapabilityStatus.Available))
            .ToList();
}
