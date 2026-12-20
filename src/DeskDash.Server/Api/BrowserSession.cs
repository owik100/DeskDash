using DeskDash.Core.Devices;

namespace DeskDash.Server.Api;

/// <summary>
/// The browser session: the paired browser's token in an HttpOnly, Secure, SameSite=Strict cookie named with the
/// __Host- prefix (no Domain, Path=/). Requests carrying it are only accepted from the DeskDash page on this server
/// (Origin and, when the browser sends it, Sec-Fetch-Site).
/// </summary>
public static class BrowserSession
{
    public const string CookieName = "__Host-deskdash";

    /// <summary>The browser keeps the cookie this long; browsers cap it at 400 days.</summary>
    public static readonly TimeSpan CookieLifetime = TimeSpan.FromDays(400);

    public static string? TokenOf(HttpRequest request) => request.Cookies[CookieName];

    /// <summary>Gives the browser its session cookie.</summary>
    public static void SetCookie(HttpResponse response, string token) =>
        response.Cookies.Append(CookieName, token, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = true,
            Path = "/",
            MaxAge = CookieLifetime,
            IsEssential = true,
        });

    public static void ClearCookie(HttpResponse response) =>
        response.Cookies.Delete(CookieName, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = true,
            Path = "/",
        });

    /// <summary>
    /// True when a request with the session cookie comes from the server's own page: Origin (when sent) must be the
    /// server's scheme and Host, and Sec-Fetch-Site (when sent) must be "same-origin".
    /// </summary>
    public static bool IsSameOrigin(HttpRequest request)
    {
        var site = request.Headers["Sec-Fetch-Site"].ToString();
        if (site.Length > 0 && !string.Equals(site, "same-origin", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var origin = request.Headers.Origin.ToString();
        if (origin.Length == 0)
        {
            return true;
        }

        return string.Equals(origin, $"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Who holds the browser session cookie: a paired browser, or null (missing, wrong, revoked, not a browser).</summary>
    public static ClientIdentity? Identify(HttpContext context, ClientAccess access) =>
        TokenOf(context.Request) is { Length: > 0 } token && access.Identify(token) is { Device: { Kind: DeviceKind.Browser } } identity
            ? identity
            : null;
}
