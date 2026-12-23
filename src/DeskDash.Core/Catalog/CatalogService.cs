using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Catalog;

/// <summary>A data key as shown in the catalog, with its state on this machine.</summary>
public sealed record CatalogKey(DataKeyInfo Info, CapabilityStatus Status);

/// <summary>An action as shown in the catalog, with its state on this machine.</summary>
public sealed record CatalogAction(ActionInfo Info, CapabilityStatus Status);

/// <summary>
/// What this machine offers: every registered key and action with its state (available / needsSetup / unsupported).
/// </summary>
public sealed class CatalogService
{
    private readonly IDataStore _store;
    private readonly IPlatformCapabilities _capabilities;
    private readonly ActionDispatcher _actions;

    public CatalogService(IDataStore store, IPlatformCapabilities capabilities, ActionDispatcher actions)
    {
        _store = store;
        _capabilities = capabilities;
        _actions = actions;
    }

    public IReadOnlyList<CatalogKey> GetKeys() =>
        _store.Keys.Where(info => info.Listed).Select(info => new CatalogKey(info, StatusOf(info))).ToList();

    private CapabilityStatus StatusOf(DataKeyInfo info) =>
        info.Unsupported is { } reason ? CapabilityStatus.Unsupported(reason)
        : info.Feature is { } feature ? _capabilities.GetStatus(feature)
        : CapabilityStatus.Available;

    public IReadOnlyList<CatalogAction> GetActions() =>
        _actions.Actions.Select(info => new CatalogAction(info, _actions.GetStatus(info))).ToList();
}
