namespace DeskDash.Server.Hosting;

/// <summary>
/// /app: where the pairing QR code points (http://&lt;ip&gt;:&lt;port&gt;/app?pair=&lt;code&gt;). The DeskDash app reads the link
/// itself; a device's own camera opens it in the browser instead, and lands here: a page that says to scan the code in
/// the app. Open to the network (it holds nothing), never repeats the code. Later the browser client lives here.
/// </summary>
public static class AppPage
{
    public const string Route = "/app";

    public static IEndpointRouteBuilder MapAppPage(this IEndpointRouteBuilder app)
    {
        // Also answers /app/: routing ignores a trailing slash.
        app.MapGet(Route, Page).ExcludeFromDescription();
        return app;
    }

    private static IResult Page(HttpResponse response)
    {
        response.Headers.CacheControl = "no-store";
        return Results.Content(Html, "text/html; charset=utf-8");
    }

    private const string Html = """
        <!DOCTYPE html>
        <html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>DeskDash</title></head>
        <body style="font-family: system-ui, sans-serif; max-width: 30rem; margin: 3rem auto; padding: 0 1.25rem; line-height: 1.5">
        <h1 style="font-size: 1.5rem">Scan this code in the DeskDash app</h1>
        <p>This QR code pairs a device with DeskDash on your computer. The device's camera opened it in the browser,
        which can't pair.</p>
        <p>Open the DeskDash app and tap <strong>Scan pairing code</strong> on its start screen, or choose
        <strong>Enter the code by hand</strong> and type the six digits shown under the code. Already paired with
        another computer? The start screen is in <strong>Settings &rarr; Open start screen</strong>.</p>
        </body></html>
        """;
}
