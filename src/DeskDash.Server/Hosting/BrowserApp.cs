using System.Net;
using Microsoft.Extensions.FileProviders;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The browser client: the app built for the web (mobile, npm run build:app) served at /app, from "Admin:AppPath"
/// (default wwwroot/app). Open to the network (over HTTPS); every browser request is 404 while Browser.Enabled is off.
/// Paths of the app (e.g. /app/settings) get index.html, as a single-page app needs.
/// </summary>
public static class BrowserApp
{
    public const string Route = "/app";

    public static WebApplication UseBrowserApp(this WebApplication app)
    {
        var configured = app.Configuration["Admin:AppPath"];
        var folder = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath,
            configured is { Length: > 0 } ? configured : Path.Combine("wwwroot", "app")));
        // The provider needs the folder to exist; a build later fills it while the server runs.
        Directory.CreateDirectory(folder);
        var files = new PhysicalFileProvider(folder);
        var index = Path.Combine(folder, "index.html");

        app.UseWhen(context => context.Request.Path.StartsWithSegments(Route), branch =>
        {
            branch.Use(async (context, next) =>
            {
                if (!context.RequestServices.GetRequiredService<LiveSettings>().Current.BrowserEnabled)
                {
                    context.Response.StatusCode = StatusCodes.Status404NotFound;
                    return;
                }

                // Relative links need the trailing slash.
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

            branch.Run(async context =>
            {
                context.Response.ContentType = "text/html; charset=utf-8";
                context.Response.Headers.CacheControl = "no-cache";
                await context.Response.SendFileAsync(index);
            });
        });

        return app;
    }

    private static string NotBuiltPage(string folder) => $"""
        <!DOCTYPE html>
        <html lang="en"><head><meta charset="utf-8"><title>DeskDash</title></head>
        <body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; line-height: 1.5">
        <h1>The browser app is not built yet</h1>
        <p>Build it once, then reload this page:</p>
        <pre style="background: #f4f5fa; padding: 1rem">cd mobile
        npm install
        npm run build:app</pre>
        <p>It goes to <code>{WebUtility.HtmlEncode(folder)}</code>.</p>
        </body></html>
        """;
}
