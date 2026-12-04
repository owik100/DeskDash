using System.Net;
using DeskDash.Server.Api.Admin;
using Microsoft.Extensions.FileProviders;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The admin panel (web/admin, built with npm run build) served at /admin, on this computer only. The files come
/// from "Admin:PanelPath", relative to the server's folder; default wwwroot/admin, where the build puts them.
/// </summary>
public static class AdminPanel
{
    public const string Route = "/admin";

    public static WebApplication UseAdminPanel(this WebApplication app)
    {
        var configured = app.Configuration["Admin:PanelPath"];
        var folder = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath,
            configured is { Length: > 0 } ? configured : Path.Combine("wwwroot", "admin")));

        // The provider needs the folder to exist; a build later fills it while the server runs.
        Directory.CreateDirectory(folder);
        var files = new PhysicalFileProvider(folder);
        var index = Path.Combine(folder, "index.html");

        app.UseWhen(context => context.Request.Path.StartsWithSegments(Route), branch =>
        {
            branch.Use(async (context, next) =>
            {
                if (AdminGuard.PageRefusal(context) is { } refusal)
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsync(refusal + " Open http://localhost:" + context.Request.Host.Port + "/admin on that computer.");
                    return;
                }

                // Relative links in the panel need the trailing slash.
                if (context.Request.Path.Equals(Route, StringComparison.OrdinalIgnoreCase))
                {
                    context.Response.Redirect(Route + "/" + context.Request.QueryString);
                    return;
                }

                if (!File.Exists(index))
                {
                    context.Response.StatusCode = StatusCodes.Status404NotFound;
                    context.Response.ContentType = "text/html; charset=utf-8";
                    await context.Response.WriteAsync(NotBuiltPage(folder));
                    return;
                }

                await next();
            });

            branch.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files, RequestPath = Route });
            branch.UseStaticFiles(new StaticFileOptions
            {
                FileProvider = files,
                RequestPath = Route,
                OnPrepareResponse = file =>
                {
                    // index.html names the current build's files, so it is always fetched again; those files have
                    // a hash in their names and may be cached.
                    file.Context.Response.Headers.CacheControl = file.File.Name == "index.html" ? "no-cache" : "public, max-age=31536000, immutable";
                },
            });
        });

        return app;
    }

    private static string NotBuiltPage(string folder) => $"""
        <!DOCTYPE html>
        <html lang="en"><head><meta charset="utf-8"><title>DeskDash admin</title></head>
        <body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; line-height: 1.5">
        <h1>The admin panel is not built yet</h1>
        <p>Build it once, then reload this page:</p>
        <pre style="background: #f4f5fa; padding: 1rem">cd web/admin
        npm install
        npm run build</pre>
        <p>It goes to <code>{WebUtility.HtmlEncode(folder)}</code>. While working on the panel, <code>npm run dev</code>
        serves it at <a href="http://localhost:5173/admin/">http://localhost:5173/admin/</a> instead.</p>
        </body></html>
        """;
}
