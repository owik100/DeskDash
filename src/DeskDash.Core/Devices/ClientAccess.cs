using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using DeskDash.Core.Actions;

namespace DeskDash.Core.Devices;

/// <summary>
/// Who a token belongs to: a paired device (<see cref="DeviceRegistry"/>) or a viewer, the admin panel and its
/// "Real" preview on this computer. Clients without either get no data and run no actions.
/// </summary>
public sealed class ClientAccess
{
    private readonly DeviceRegistry _devices;
    private readonly byte[] _viewerToken;

    public ClientAccess(DeviceRegistry devices)
    {
        _devices = devices;
        _viewerToken = Encoding.UTF8.GetBytes(Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32)));
    }

    /// <summary>
    /// The viewer token: new at every start of the server and kept in memory only. The admin panel gets it from the
    /// admin API, which answers only on this computer; a phone that has it can read data but run no action.
    /// </summary>
    public string ViewerToken => Encoding.UTF8.GetString(_viewerToken);

    /// <summary>The client holding <paramref name="token"/>, or null for a missing, wrong or revoked token.</summary>
    public ClientIdentity? Identify(string? token)
    {
        if (string.IsNullOrEmpty(token))
        {
            return null;
        }

        if (CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), _viewerToken))
        {
            return ClientIdentity.Viewer;
        }

        return _devices.FindByToken(token) is { } device ? new ClientIdentity(ClientRole.Device, device) : null;
    }

    /// <summary>
    /// The client holding a Bearer token: a paired app or the viewer. A browser session's token travels only in its
    /// HttpOnly cookie (<see cref="BrowserSession"/>), never as a Bearer token.
    /// </summary>
    public ClientIdentity? IdentifyBearer(string? token)
    {
        var identity = Identify(token);
        return identity?.Device is { Kind: DeviceKind.Browser } ? null : identity;
    }

    /// <summary>
    /// Whether the client may run an action of this class. A connection stays open for days, so what the device may do is
    /// looked up now, not taken from when it connected.
    /// </summary>
    public ActionAccess AccessTo(ActionClass? actionClass, ClientIdentity identity)
    {
        if (!identity.CanRunActions)
        {
            return ActionAccess.ReadOnly;
        }

        if (actionClass != ActionClass.Strong)
        {
            return ActionAccess.Allowed;
        }

        return identity.Device is { } device && _devices.Find(device.Id) is { StrongActions: true } ? ActionAccess.Allowed : ActionAccess.TurnedOff;
    }

    /// <summary>Whether the client may move the pointer and click: a switch of its own in the panel, looked up now too.</summary>
    public ActionAccess AccessToMouse(ClientIdentity identity) =>
        !identity.CanRunActions ? ActionAccess.ReadOnly
        : identity.Device is { } device && _devices.Find(device.Id) is { ControlsMouse: true } ? ActionAccess.Allowed
        : ActionAccess.TurnedOff;
}

public enum ActionAccess
{
    Allowed,

    /// <summary>A viewer: reads data only.</summary>
    ReadOnly,

    /// <summary>A strong action or the mouse, from a device not allowed it in the panel.</summary>
    TurnedOff,
}

public enum ClientRole
{
    /// <summary>A paired device: reads data and runs actions.</summary>
    Device,

    /// <summary>The admin panel or its preview: reads data only.</summary>
    Viewer,
}

/// <param name="Device">The paired device; null for a viewer.</param>
public sealed record ClientIdentity(ClientRole Role, PairedDevice? Device)
{
    public static readonly ClientIdentity Viewer = new(ClientRole.Viewer, null);

    public bool CanRunActions => Role == ClientRole.Device;
}
