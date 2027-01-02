using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Devices;
using DeskDash.Core.Input;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Server.Api;
using DeskDash.Server.Hosting;
using Microsoft.AspNetCore.SignalR;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>
/// SignalR hub at /hubs/desk for the phone and the admin panel. A client calls <see cref="Hello"/> first, with its
/// token (a paired device's, or the viewer token of the admin panel), then
/// <see cref="Subscribe"/> to the keys of its visible widgets: it gets their current values at once and then
/// only changes, through the client method "Data". <see cref="Action"/> runs an action and returns its result, <see cref="Mouse"/> moves
/// the pointer.
/// </summary>
public sealed class DeskHub : Hub<IDeskClient>
{
    private const string DeviceItem = "device";
    private const string IdentityItem = "identity";

    private readonly DemandTracker _demand;
    private readonly SignalRBroadcaster _broadcaster;
    private readonly ActionDispatcher _actions;
    private readonly MouseControl _mouse;
    private readonly ConnectedClients _clients;
    private readonly ClientAccess _access;
    private readonly LiveSettings _live;
    private readonly TimeProvider _time;
    private readonly ILogger<DeskHub> _logger;

    public DeskHub(
        DemandTracker demand,
        SignalRBroadcaster broadcaster,
        ActionDispatcher actions,
        MouseControl mouse,
        ConnectedClients clients,
        ClientAccess access,
        LiveSettings live,
        TimeProvider time,
        ILogger<DeskHub> logger)
    {
        _access = access;
        _live = live;
        _demand = demand;
        _broadcaster = broadcaster;
        _actions = actions;
        _mouse = mouse;
        _clients = clients;
        _time = time;
        _logger = logger;
    }

    private string ClientId => SignalRBroadcaster.ClientId(Context.ConnectionId);

    /// <summary>The name the client gave in Hello, for the log.</summary>
    private string Device => Context.Items.TryGetValue(DeviceItem, out var device) ? (string)device! : "unnamed";

    /// <summary>
    /// Checks the protocol version (one of <see cref="DeskProtocol"/>'s range) and the token, and introduces the device.
    /// Must come before anything else.
    /// </summary>
    public WelcomeMessage Hello(HelloMessage hello)
    {
        if (hello is null)
        {
            throw new HubException("Hello needs { protocol, device }");
        }

        // The message is shown on the device as it is: it says which of the two to update.
        if (hello.Protocol < DeskProtocol.MinVersion)
        {
            throw new HubException(
                $"This app is too old for DeskDash on this PC (protocol {hello.Protocol}; the PC takes {DeskProtocol.Range}). Update the app.");
        }

        if (hello.Protocol > DeskProtocol.Version)
        {
            throw new HubException(
                $"DeskDash on this PC is older than the app (protocol {hello.Protocol}; the PC takes {DeskProtocol.Range}). Update DeskDash on the PC.");
        }

        var http = Context.GetHttpContext();
        var address = http?.Connection.RemoteIpAddress;
        var given = NameForLog(hello.Device);
        ClientIdentity? identity;
        if (!string.IsNullOrEmpty(hello.Token))
        {
            identity = _access.IdentifyBearer(hello.Token);
        }
        else if (http is not null && BrowserSession.TokenOf(http.Request) is { Length: > 0 })
        {
            if (!_live.Current.BrowserEnabled)
            {
                throw new HubException("Browser access is turned off in Settings.");
            }

            identity = BrowserSession.IsSameOrigin(http.Request) ? BrowserSession.Identify(http, _access) : null;
        }
        else
        {
            identity = null;
        }

        if (identity is null)
        {
            _logger.LogWarning("{Device} from {Address} refused: not paired ({ConnectionId})", given, address, Context.ConnectionId);
            throw new HubException(Api.DeviceAccessFilter.NotPaired);
        }

        var device = identity.Device?.Name ?? given;
        Context.Items[DeviceItem] = device;
        Context.Items[IdentityItem] = identity;
        // Only paired devices are listed in the admin status, not the admin panel and its preview.
        if (identity.Device is { } paired)
        {
            var context = Context;
            _clients.Add(Context.ConnectionId, new ConnectedClient(
                paired.Id, device, address?.IsIPv4MappedToIPv6 == true ? address.MapToIPv4().ToString() : address?.ToString(), _time.GetUtcNow(),
                AppVersion(hello.App), hello.Protocol),
                () => context.Abort());
        }

        _logger.LogInformation("{Device} connected as {Role} ({ConnectionId})", device, identity.Role, Context.ConnectionId);
        return new WelcomeMessage(hello.Protocol, ServerInfo.Version);
    }

    /// <summary>
    /// The name a client gave in Hello, for the log (and for the preview, which is not paired): at most
    /// <see cref="DeviceRegistry.MaxNameLength"/> characters, line breaks and other control characters as spaces, so a
    /// client that is not paired can't fill the log or write lines of its own into it.
    /// </summary>
    public static string NameForLog(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return "unnamed";
        }

        var clean = new string(name.Select(c => char.IsControl(c) ? ' ' : c).ToArray()).Trim();
        if (clean.Length <= DeviceRegistry.MaxNameLength)
        {
            return clean;
        }

        var cut = DeviceRegistry.MaxNameLength;
        if (char.IsHighSurrogate(clean[cut - 1]))
        {
            cut--; // not half an emoji
        }

        return clean[..cut].TrimEnd() + "…";
    }

    /// <summary>The app's version as it gave it, for the admin panel: trimmed and short, or null.</summary>
    private static string? AppVersion(string? app)
    {
        var version = app?.Trim();
        return string.IsNullOrEmpty(version) ? null : version.Length > 32 ? version[..32] : version;
    }

    /// <summary>Starts watching keys or patterns ("cpu.usage", "audio.*"); their current values are sent right away.</summary>
    public async Task Subscribe(string[]? keys)
    {
        RequireHello();
        RequireBrowserAllowed();
        if (keys is not { Length: > 0 })
        {
            return;
        }

        try
        {
            _demand.Subscribe(ClientId, keys);
        }
        catch (ArgumentException ex)
        {
            throw new HubException(ex.Message);
        }

        // One line per page switch on the phone: shows that only the keys on screen are sent.
        _logger.LogInformation("{Device} subscribed: {Keys}", Device, string.Join(", ", keys));
        await _broadcaster.SendStateAsync(Context.ConnectionId, keys, Context.ConnectionAborted);
    }

    /// <summary>Stops watching keys or patterns, exactly as they were subscribed.</summary>
    public void Unsubscribe(string[]? keys)
    {
        RequireHello();
        if (keys is not { Length: > 0 })
        {
            return;
        }

        _demand.Unsubscribe(ClientId, keys);
        _logger.LogInformation("{Device} unsubscribed: {Keys}", Device, string.Join(", ", keys));
    }

    /// <summary>Runs an action with { "value": ... } (or nothing) and returns { ok, error?, code? }.</summary>
    public async Task<ActionResultDto> Action(string action, JsonElement? args)
    {
        RequireHello();
        RequireBrowserAllowed();
        if (DeviceAccessFilter.ActionRefusal(_access.AccessTo(_actions.ClassOf(action), (ClientIdentity)Context.Items[IdentityItem]!)) is { } refusal)
        {
            throw new HubException(refusal);
        }

        var outcome = await _actions.ExecuteAsync(action ?? "", args, Context.ConnectionAborted);
        return ActionResultDto.From(outcome);
    }

    /// <summary>
    /// Moves the pointer of this computer and clicks: [{ "do": "move", "x": 4, "y": -2 }, { "do": "press", "button": "left" }],
    /// in this order. Not an action: a finger sends dozens of these a second, and the next come before the first is
    /// answered. What the client holds is let go when it disconnects.
    /// </summary>
    public ActionResultDto Mouse(MouseStepDto[]? steps)
    {
        RequireHello();
        RequireBrowserAllowed();
        if (DeviceAccessFilter.MouseRefusal(_access.AccessToMouse((ClientIdentity)Context.Items[IdentityItem]!)) is { } refusal)
        {
            _mouse.Release(ClientId);
            throw new HubException(refusal);
        }

        var read = steps?.Select(s => s?.Read()).ToList() ?? [];
        if (read.Count is 0 or > MouseControl.MaxSteps || read.Contains(null))
        {
            throw new HubException($"Mouse needs 1 to {MouseControl.MaxSteps} steps: {{ do: move or scroll, x, y }} or {{ do: press or release, button: left, middle or right }}");
        }

        try
        {
            _mouse.Do(ClientId, [.. read.Select(s => s!.Value)]);
            return ActionResultDto.From(ActionOutcome.Success);
        }
        catch (PlatformException ex)
        {
            return ActionResultDto.From(ActionOutcome.Fail(ActionErrorCode.Failed, ex.Message));
        }
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        _mouse.Release(ClientId);
        _demand.RemoveClient(ClientId);
        _clients.Remove(Context.ConnectionId);
        if (Context.Items.TryGetValue(DeviceItem, out var device))
        {
            _logger.LogInformation("{Device} disconnected ({ConnectionId})", device, Context.ConnectionId);
        }

        return base.OnDisconnectedAsync(exception);
    }

    private void RequireHello()
    {
        if (!Context.Items.ContainsKey(DeviceItem))
        {
            throw new HubException("Call Hello first");
        }
    }

    /// <summary>A browser session loses the hub at once when Browser access is turned off in Settings.</summary>
    private void RequireBrowserAllowed()
    {
        if (Context.Items.TryGetValue(IdentityItem, out var value) &&
            value is ClientIdentity { Device: { Kind: DeviceKind.Browser } } &&
            !_live.Current.BrowserEnabled)
        {
            throw new HubException("Browser access is turned off in Settings.");
        }
    }
}
