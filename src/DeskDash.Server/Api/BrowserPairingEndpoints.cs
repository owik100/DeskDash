using DeskDash.Core.Devices;
using DeskDash.Server.Hosting;

namespace DeskDash.Server.Api;

/// <summary>
/// POST /api/pair/browser: a browser exchanges the short one-time code shown in the admin panel (Devices → Add a
/// browser) for a session cookie. The token is never in the response body: it goes only into the HttpOnly cookie
/// (<see cref="BrowserSession"/>). Open to the network: the one-time code is what proves the user allowed it.
/// </summary>
public static class BrowserPairingEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;

    private const string PairShape = "{ \"code\": \"ABCD-EFGH\", \"name\": \"Safari on iPhone\" }";

    public static IEndpointRouteBuilder MapBrowserPairing(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/pair/browser", PairBrowserAsync)
            .WithTags("Pairing")
            .WithName("PairBrowser")
            .WithSummary("Exchange the short browser pairing code from the admin panel for a session cookie (HttpOnly, Secure, SameSite=Strict); the code works once")
            .Produces<BrowserPairedDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
        return app;
    }

    private static async Task<IResult> PairBrowserAsync(
        HttpRequest request,
        HttpResponse response,
        BrowserPairingCodes codes,
        DeviceRegistry devices,
        LiveSettings live,
        ILogger<BrowserPairingCodes> logger,
        CancellationToken cancellationToken)
    {
        if (!live.Current.BrowserEnabled)
        {
            return Results.NotFound(new ErrorDto("Browser access is turned off in Settings."));
        }

        var (body, refusal) = await RequestBody.ReadJsonAsync<PairRequestDto>(request, MaxBodyBytes, PairShape, cancellationToken);
        if (body is null)
        {
            return refusal!;
        }

        if (devices.FileError is { } fileError)
        {
            // Checked before the code is used up, so the same code works once the file is fixed.
            return Results.Json(new ErrorDto(fileError), statusCode: StatusCodes.Status409Conflict);
        }

        var result = codes.Redeem(body.Code);
        if (result != RedeemResult.Ok)
        {
            logger.LogWarning("Browser pairing refused from {Address}: {Result}", request.HttpContext.Connection.RemoteIpAddress, result);
            return Refused(result);
        }

        try
        {
            var name = string.IsNullOrWhiteSpace(body.Name) ? "Browser" : body.Name;
            var paired = devices.Add(name, DeviceKind.Browser);
            BrowserSession.SetCookie(response, paired.Token);
            return Results.Ok(new BrowserPairedDto(paired.Device.Id, paired.Device.Name));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto($"The browser can't be saved: {ex.Message}"), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static IResult Refused(RedeemResult result) =>
        Results.Json(new AccessRefusedDto(Refusal(result), ApiNames.Of(result)), statusCode: StatusCodes.Status403Forbidden);

    private static string Refusal(RedeemResult result) => result switch
    {
        RedeemResult.NoCode => "No browser pairing code is waiting: open Devices → Pair a browser in the admin panel on the computer and try again.",
        RedeemResult.WrongCode => "The code is wrong.",
        _ => $"The code was tried {BrowserPairingCodes.MaxWrongTries} times, so it no longer works: get a new one in the admin panel under Devices → Pair a browser.",
    };
}

/// <summary>Response of POST /api/pair/browser: who paired; the token is in the Set-Cookie header only.</summary>
public sealed record BrowserPairedDto(string DeviceId, string Name);
