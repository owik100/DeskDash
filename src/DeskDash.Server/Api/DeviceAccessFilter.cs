using System.Text.Json.Serialization;
using DeskDash.Core.Devices;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Hosting;
using Microsoft.Net.Http.Headers;

namespace DeskDash.Server.Api;

/// <summary>
/// Lets through requests from paired devices and the admin panel; the rest get 401 { error, code: "notPaired" }.
/// A device sends its token as "Authorization: Bearer &lt;token&gt;". The admin panel passes as it does for the
/// admin API (<see cref="AdminGuard"/>), or with the viewer token. A viewer token reads only: on endpoints that run
/// actions it gets 403 { error, code: "readOnly" }.
/// </summary>
public sealed class DeviceAccessFilter : IEndpointFilter
{
    private readonly ClientAccess _access;
    private readonly LiveSettings _live;
    private readonly ILogger<DeviceAccessFilter> _logger;
    private readonly bool _runsActions;

    private DeviceAccessFilter(ClientAccess access, LiveSettings live, ILogger<DeviceAccessFilter> logger, bool runsActions)
    {
        _access = access;
        _live = live;
        _logger = logger;
        _runsActions = runsActions;
    }

    /// <summary>For endpoints that only read.</summary>
    public static DeviceAccessFilter Reading(IServiceProvider services) => Create(services, runsActions: false);

    /// <summary>For endpoints that run actions: a viewer is refused.</summary>
    public static DeviceAccessFilter Acting(IServiceProvider services) => Create(services, runsActions: true);

    private static DeviceAccessFilter Create(IServiceProvider services, bool runsActions) => new(
        services.GetRequiredService<ClientAccess>(),
        services.GetRequiredService<LiveSettings>(),
        services.GetRequiredService<ILogger<DeviceAccessFilter>>(),
        runsActions);

    /// <summary>Key in HttpContext.Items of the <see cref="ClientIdentity"/> of a request that came with a token.</summary>
    public const string IdentityItem = "deskdash.identity";

    /// <summary>Who sent the request: set for a token, null for the admin panel passing as it does for the admin API.</summary>
    public static ClientIdentity? IdentityOf(HttpContext context) =>
        context.Items.TryGetValue(IdentityItem, out var identity) ? identity as ClientIdentity : null;

    public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (BearerToken(http.Request) is { } token)
        {
            var identity = _access.IdentifyBearer(token);
            http.Items[IdentityItem] = identity;
            return identity switch
            {
                null => Refused(http, notPaired: true),
                { CanRunActions: true } => next(context),
                _ when !_runsActions => next(context),
                _ => Refused(http, notPaired: false),
            };
        }

        // The admin panel before the cookie: cookies don't tell ports apart, so a browser paired at https://localhost
        // sends its session to the panel at http://localhost too, and an ended session must not close the panel's requests.
        if (AdminGuard.Refusal(http) is null)
        {
            return next(context);
        }

        if (BrowserSession.TokenOf(http.Request) is { Length: > 0 })
        {
            if (!_live.Current.BrowserEnabled)
            {
                return ValueTask.FromResult<object?>(Results.Json(
                    new ErrorDto("Browser access is turned off in Settings."), statusCode: StatusCodes.Status404NotFound));
            }

            if (!BrowserSession.IsSameOrigin(http.Request))
            {
                _logger.LogWarning("Refused {Method} {Path} from {Address}: browser cookie from another origin", http.Request.Method, http.Request.Path, http.Connection.RemoteIpAddress);
                return ValueTask.FromResult<object?>(Results.Json(
                    new AccessRefusedDto("The browser session cookie can only be used by the DeskDash page on this server.", "crossSite"),
                    statusCode: StatusCodes.Status403Forbidden));
            }

            var identity = BrowserSession.Identify(http, _access);
            http.Items[IdentityItem] = identity;
            return identity switch
            {
                null => Refused(http, notPaired: true),
                { CanRunActions: true } => next(context),
                _ when !_runsActions => next(context),
                _ => Refused(http, notPaired: false),
            };
        }

        return Refused(http, notPaired: true);
    }

    private ValueTask<object?> Refused(HttpContext http, bool notPaired)
    {
        if (notPaired)
        {
            _logger.LogWarning("Refused {Method} {Path} from {Address}: not paired", http.Request.Method, http.Request.Path, http.Connection.RemoteIpAddress);
            return Refuse(StatusCodes.Status401Unauthorized, NotPaired, "notPaired");
        }

        return Refuse(StatusCodes.Status403Forbidden, ReadOnly, "readOnly");
    }

    public const string NotPaired =
        "This device is not paired with the server, or was removed. Pair it in the admin panel under Devices.";

    /// <summary>
    /// Why the client may not run an action, or null when it may. Shown on the device as it is, so it says what to do.
    /// The same words for every transport.
    /// </summary>
    public static string? ActionRefusal(ActionAccess access) => access switch
    {
        ActionAccess.Allowed => null,
        ActionAccess.TurnedOff => "Go to Devices in DeskDash on your PC and turn on Apps, shortcuts and OBS under Permissions.",
        _ => ReadOnly,
    };

    /// <summary>Why the client may not use the mouse, or null when it may.</summary>
    public static string? MouseRefusal(ActionAccess access) => access == ActionAccess.TurnedOff
        ? "Go to Devices in DeskDash on your PC and turn on Mouse under Permissions."
        : ActionRefusal(access);

    private const string ReadOnly = "This connection can only read data, not run actions.";

    /// <summary>The token of "Authorization: Bearer &lt;token&gt;", or null.</summary>
    public static string? BearerToken(HttpRequest request)
    {
        var header = request.Headers[HeaderNames.Authorization].ToString();
        const string scheme = "Bearer ";
        return header.StartsWith(scheme, StringComparison.OrdinalIgnoreCase) && header.Length > scheme.Length
            ? header[scheme.Length..].Trim()
            : null;
    }

    private static ValueTask<object?> Refuse(int status, string error, string code) =>
        ValueTask.FromResult<object?>(Results.Json(new AccessRefusedDto(error, code), statusCode: status));
}

/// <summary>A refused request: { "error": "...", "code": "notPaired" } (or "readOnly").</summary>
public sealed record AccessRefusedDto(
    string Error,
    [property: JsonPropertyName("code")] string Code);
