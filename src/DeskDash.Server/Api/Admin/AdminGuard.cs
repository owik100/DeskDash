using System.Net;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// Lets through only requests made on this computer by the admin panel; the rest get 403 { error }:
/// <list type="bullet">
/// <item>the connection comes from a loopback address (127.0.0.1, ::1): other computers in the LAN are refused;</item>
/// <item>the Host header is localhost, 127.0.0.1 or [::1]: a web page using DNS rebinding sends its own host name;</item>
/// <item>the <see cref="HeaderName"/> header is present: a page from another site cannot add it without a CORS
/// preflight, which the server never allows, so it cannot send changes in the user's name (CSRF).</item>
/// </list>
/// Remote access with an admin password comes in phase 4. Behind a tunnel to this computer (adb reverse for a phone
/// on USB, ngrok, a port proxy) a request also comes from a loopback address with Host localhost: before actions can
/// start programs (phase 7) the admin API also needs a key only the panel has (see docs, phase 4).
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
        if (Refusal(http) is { } refusal)
        {
            _logger.LogWarning("Admin API refused {Method} {Path} from {Address} (Host {Host}): {Refusal}",
                http.Request.Method, http.Request.Path, http.Connection.RemoteIpAddress, http.Request.Host.Value, refusal);
            return ValueTask.FromResult<object?>(Results.Json(new ErrorDto(refusal), statusCode: StatusCodes.Status403Forbidden));
        }

        return next(context);
    }

    /// <summary>Why the request is refused, or null when it may go on.</summary>
    public static string? Refusal(HttpContext context)
    {
        if (PageRefusal(context) is { } refusal)
        {
            return refusal;
        }

        if (string.IsNullOrEmpty(context.Request.Headers[HeaderName]))
        {
            return $"The admin API needs the header {HeaderName}.";
        }

        return null;
    }

    /// <summary>
    /// For the panel's own files under /admin: this computer and host name only, without the header, which a
    /// browser opening the address does not send. The files hold nothing secret; the API behind them needs the header.
    /// </summary>
    public static string? PageRefusal(HttpContext context)
    {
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
