using System.Net;
using DeskDash.Server.Api.Admin;
using Microsoft.Extensions.FileProviders;

namespace DeskDash.Server.Hosting;

/// <summary>
/// Pages served on this computer only; while phones on USB are set up, to a browser with the admin key only (see
/// <see cref="AdminKey"/>). The link with the key (?key=...) gives the browser the key's cookie and goes on to the
/// same page without the key; while the key is not needed, the browser gets the cookie with the page.
/// - the admin panel (web/admin, built with npm run build) at /admin, from "Admin:PanelPath" (default wwwroot/admin);
/// - the phone app built for the browser (mobile, npm run build:preview) at /preview, from "Admin:PreviewPath"
///   (default wwwroot/preview): the dashboards as the phone shows them, for a look on the PC.
/// Paths are relative to the server's folder.
/// </summary>
public static class AdminPanel
{
    public const string Route = "/admin";
    public const string PreviewRoute = "/preview";

    public static WebApplication UseAdminPanel(this WebApplication app)
    {
        app.UseLocalPages(Route, Folder(app, "Admin:PanelPath", "admin"), PanelNotBuilt, appRoutes: false);
        app.UseLocalPages(PreviewRoute, Folder(app, "Admin:PreviewPath", "preview"), PreviewNotBuilt, appRoutes: true);
        return app;
    }

    private static string Folder(WebApplication app, string setting, string fallback)
    {
        var configured = app.Configuration[setting];
        return Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath,
            configured is { Length: > 0 } ? configured : Path.Combine("wwwroot", fallback)));
    }

    /// <param name="appRoutes">
    /// The app has its own paths (the phone app's /preview/settings): a path that is no file gets index.html.
    /// </param>
    private static void UseLocalPages(this WebApplication app, string route, string folder, Func<string, string> notBuilt, bool appRoutes)
    {
        // The provider needs the folder to exist; a build later fills it while the server runs.
        Directory.CreateDirectory(folder);
        var files = new PhysicalFileProvider(folder);
        var index = Path.Combine(folder, "index.html");

        app.UseWhen(context => context.Request.Path.StartsWithSegments(route), branch =>
        {
            branch.Use(async (context, next) =>
            {
                if (AdminGuard.PageRefusal(context) is { } refusal)
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsync(refusal + " Open http://localhost:" + context.Request.Host.Port + route + " on that computer.");
                    return;
                }

                var key = context.RequestServices.GetRequiredService<AdminKey>();
                if (context.Request.Query.ContainsKey(AdminKey.QueryName))
                {
                    if (!key.Matches(context.Request.Query[AdminKey.QueryName]))
                    {
                        await NoKeyPage(context, key, "The key in this link is not the server's key (it changes when admin.key is deleted).");
                        return;
                    }

                    // The key leaves the address bar: the cookie carries it from now on.
                    key.SetCookie(context.Response);
                    context.Response.Headers.CacheControl = "no-store";
                    context.Response.Redirect(context.Request.PathBase + context.Request.Path + QueryWithout(context.Request.Query, AdminKey.QueryName));
                    return;
                }

                if (!key.IsIn(context.Request))
                {
                    if (key.Required)
                    {
                        await NoKeyPage(context, key, "This browser has no admin key yet.");
                        return;
                    }

                    key.SetCookie(context.Response);
                }

                // Relative links need the trailing slash.
                if (context.Request.Path.Equals(route, StringComparison.OrdinalIgnoreCase))
                {
                    context.Response.Redirect(route + "/" + context.Request.QueryString);
                    return;
                }

                if (!File.Exists(index))
                {
                    context.Response.StatusCode = StatusCodes.Status404NotFound;
                    context.Response.ContentType = "text/html; charset=utf-8";
                    await context.Response.WriteAsync(notBuilt(folder));
                    return;
                }

                await next();
            });

            branch.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files, RequestPath = route });
            branch.UseStaticFiles(new StaticFileOptions
            {
                FileProvider = files,
                RequestPath = route,
                OnPrepareResponse = file =>
                {
                    // index.html names the current build's files, so it is always fetched again; those files have
                    // a hash in their names and may be cached.
                    file.Context.Response.Headers.CacheControl = file.File.Name == "index.html" ? "no-cache" : "public, max-age=31536000, immutable";
                },
            });

            if (appRoutes)
            {
                branch.Run(async context =>
                {
                    context.Response.ContentType = "text/html; charset=utf-8";
                    context.Response.Headers.CacheControl = "no-cache";
                    await context.Response.SendFileAsync(index);
                });
            }
        });
    }

    private static QueryString QueryWithout(IQueryCollection query, string name) =>
        QueryString.Create(query.Where(p => p.Key != name).SelectMany(p => p.Value.Select(v => KeyValuePair.Create(p.Key, v))));

    /// <summary>403 with where to find the link with the key; the key itself is never in the page.</summary>
    private static Task NoKeyPage(HttpContext context, AdminKey key, string why)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        context.Response.ContentType = "text/html; charset=utf-8";
        context.Response.Headers.CacheControl = "no-store";
        var link = $"http://localhost:{context.Request.Host.Port ?? 80}{Route}/?{AdminKey.QueryName}=...";
        return context.Response.WriteAsync($"""
            <!DOCTYPE html>
            <html lang="en"><head><meta charset="utf-8"><title>DeskDash admin</title></head>
            <body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; line-height: 1.5">
            <h1>Open the panel from the server's link</h1>
            <p>{WebUtility.HtmlEncode(why)} The admin panel needs it while phones on USB are set up: through the cable
            a phone reaches the server as this computer, so the key shows it is you.</p>
            <p>The server shows the link in its console when it starts: <code>{WebUtility.HtmlEncode(link)}</code>. Open it once in
            this browser; after that the panel opens at <code>{Route}</code> as usual.</p>
            <p>The key is also in <code>{WebUtility.HtmlEncode(key.Path)}</code>: put it after <code>?{AdminKey.QueryName}=</code>.</p>
            </body></html>
            """);
    }

    private static string PanelNotBuilt(string folder) => NotBuiltPage(
        "DeskDash admin",
        "The admin panel is not built yet",
        "cd web/admin\nnpm install\nnpm run build",
        folder,
        """While working on the panel, <code>npm run dev</code> serves it at <a href="http://localhost:5173/admin/">http://localhost:5173/admin/</a> instead.""");

    private static string PreviewNotBuilt(string folder) => NotBuiltPage(
        "DeskDash preview",
        "The phone preview is not built yet",
        "cd mobile\nnpm install\nnpm run build:preview",
        folder,
        "It is the phone app built for the browser: the dashboards as the phone shows them.");

    private static string NotBuiltPage(string title, string heading, string commands, string folder, string note) => $"""
        <!DOCTYPE html>
        <html lang="en"><head><meta charset="utf-8"><title>{title}</title></head>
        <body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; line-height: 1.5">
        <h1>{heading}</h1>
        <p>Build it once, then reload this page:</p>
        <pre style="background: #f4f5fa; padding: 1rem">{commands}</pre>
        <p>It goes to <code>{WebUtility.HtmlEncode(folder)}</code>. {note}</p>
        </body></html>
        """;
}
