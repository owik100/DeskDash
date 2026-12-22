using System.Net;
using Microsoft.Extensions.FileProviders;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The browser client: the app built for the web (mobile, npm run build:app) served at /app, from "Admin:AppPath"
/// (default wwwroot/app). Open to the network (over HTTPS). While Browser.Enabled is off every request is 404, with a
/// short page that says where to turn it on (it also shows that the network lets the browser through).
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
                    context.Response.ContentType = "text/html; charset=utf-8";
                    context.Response.Headers.CacheControl = "no-store";
                    await context.Response.WriteAsync(TurnedOffPage);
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
                    // The build's files in _expo and assets have a hash in their names and may be cached for good.
                    // The others (index.html, manifest.json, the icons) keep their names when they change, so the
                    // browser asks each time whether they did.
                    file.Context.Response.Headers.CacheControl = HasHashedName(file.Context.Request.Path)
                        ? "public, max-age=31536000, immutable"
                        : "no-cache";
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

    private static bool HasHashedName(PathString path) =>
        path.StartsWithSegments(Route + "/_expo") || path.StartsWithSegments(Route + "/assets");

    private const string TurnedOffPage = """
        <!DOCTYPE html>
        <html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>DeskDash</title></head>
        <body style="font-family: system-ui, sans-serif; max-width: 30rem; margin: 3rem auto; padding: 0 1.25rem; line-height: 1.5">
        <h1 style="font-size: 1.5rem">Browser access is off</h1>
        <p>This is DeskDash on your computer. To show dashboards in this browser, open the admin panel on the computer,
        turn on <strong>Settings &rarr; Browser access</strong>, then reload this page.</p>
        <p>Using the DeskDash app? Nothing to do here: pair in the app.</p>
        </body></html>
        """;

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
