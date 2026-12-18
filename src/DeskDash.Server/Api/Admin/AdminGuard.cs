using System.Net;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Lets through only requests made on this computer by the admin panel; the rest get 403 { error, code }:
/// <list type="bullet">
/// <item>the request came over plain HTTP: the HTTPS port is the phones' (and, through adb reverse, a USB phone's),
/// never the panel's ("notLocal");</item>
/// <item>the connection comes from a loopback address (127.0.0.1, ::1): other computers in the LAN are refused
/// (code "notLocal");</item>
/// <item>the Host header is localhost, 127.0.0.1 or [::1]: a web page using DNS rebinding sends its own host name
/// ("notLocal");</item>
/// <item>the <see cref="HeaderName"/> header is present: a page from another site cannot add it without a CORS
/// preflight, which the server never allows, so it cannot send changes in the user's name (CSRF) ("noHeader");</item>
/// <item>while phones on USB are set up, the browser has the <see cref="AdminKey"/> cookie ("adminKey"): through adb
/// reverse a request also comes from a loopback address with Host localhost, so the address alone does not show it
/// is the user. Otherwise a request let through gets the cookie, so the panel keeps working when USB is turned on.</item>
/// </list>
/// </summary>
public sealed class AdminGuard : IEndpointFilter
{
    public const string HeaderName = "X-DeskDash-Admin";

    private readonly ILogger<AdminGuard> _logger;

    public AdminGuard(ILogger<AdminGuard> logger)
    {
        _logger = logger;
    }

    public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var key = http.RequestServices.GetRequiredService<AdminKey>();
        if (Refusal(http, key) is { } refusal)
        {
            _logger.LogWarning("Admin API refused {Method} {Path} from {Address} (Host {Host}): {Refusal}",
                http.Request.Method, http.Request.Path, http.Connection.RemoteIpAddress, http.Request.Host.Value, refusal.Error);
            return ValueTask.FromResult<object?>(Results.Json(refusal, statusCode: StatusCodes.Status403Forbidden));
        }

        if (!key.IsIn(http.Request))
        {
            key.SetCookie(http.Response);
        }

        return next(context);
    }

    /// <summary>Why the request is refused, or null when it may go on.</summary>
    public static AccessRefusedDto? Refusal(HttpContext context) =>
        Refusal(context, context.RequestServices.GetRequiredService<AdminKey>());

    /// <inheritdoc cref="Refusal(HttpContext)"/>
    public static AccessRefusedDto? Refusal(HttpContext context, AdminKey key)
    {
        if (PageRefusal(context) is { } refusal)
        {
            return new AccessRefusedDto(refusal, "notLocal");
        }

        if (string.IsNullOrEmpty(context.Request.Headers[HeaderName]))
        {
            return new AccessRefusedDto($"The admin API needs the header {HeaderName}.", "noHeader");
        }

        if (key.Required && !key.IsIn(context.Request))
        {
            return new AccessRefusedDto(NoKey, "adminKey");
        }

        return null;
    }

    /// <summary>Why a request without the admin key's cookie is refused.</summary>
    public const string NoKey =
        "This browser has no admin key, which the admin panel needs while phones on USB are set up. Open the panel " +
        "from the link the server shows in its console when it starts (http://localhost:<port>/admin/?key=...); " +
        "after that the panel opens as usual.";

    /// <summary>
    /// Where a request comes from: this computer and host name only. For the panel's pages, which also need the admin
    /// key (see AdminPanel) but not the header, which a browser opening the address does not send.
    /// </summary>
    public static string? PageRefusal(HttpContext context)
    {
        if (context.Request.IsHttps)
        {
            return "The admin panel and its API are only at http://localhost on this computer, not over HTTPS.";
        }

        var address = context.Connection.RemoteIpAddress;
        if (address is null || !IPAddress.IsLoopback(address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address))
        {
            return "The admin API is available only on the computer running the server.";
        }

        var host = context.Request.Host.Host;
        if (!string.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase) && host is not ("127.0.0.1" or "[::1]"))
        {
            return "The admin API answers only to the host name localhost, 127.0.0.1 or [::1].";
        }

        return null;
    }
}
