using System.Text.Json.Serialization;
using DeskDash.Core.Devices;

namespace DeskDash.Server.Api;

/// <summary>
/// POST /api/pair: a device exchanges the one-time code shown in the admin panel for its own token. Open to every
/// address (the phone is not paired yet); the code is what proves the user allowed it.
/// </summary>
public static class PairingEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;

    public static IEndpointRouteBuilder MapPairing(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/pair", PairAsync)
            .WithTags("Pairing")
            .WithName("Pair")
            .WithSummary("Exchange the pairing code from the admin panel for the device's token; the code works once")
            .Produces<PairedDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<PairRefusedDto>(StatusCodes.Status403Forbidden)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
        return app;
    }

    private static async Task<IResult> PairAsync(
        HttpRequest request,
        PairingCodes codes,
        DeviceRegistry devices,
        ILogger<PairingCodes> logger,
        CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<PairRequestDto>(request, MaxBodyBytes, "{ \"code\": \"123456\", \"name\": \"Pixel 7\" }", cancellationToken);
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
            logger.LogWarning("Pairing refused for {Name} from {Address}: {Result}", body.Name, request.HttpContext.Connection.RemoteIpAddress, result);
            return Results.Json(new PairRefusedDto(Refusal(result), ApiNames.Of(result)), statusCode: StatusCodes.Status403Forbidden);
        }

        try
        {
            var paired = devices.Add(body.Name ?? "");
            return Results.Ok(new PairedDto(paired.Device.Id, paired.Device.Name, paired.Token));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Json(new ErrorDto($"The device can't be saved: {ex.Message}"), statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static string Refusal(RedeemResult result) => result switch
    {
        RedeemResult.NoCode => "No pairing code is waiting: open Devices in the admin panel on the computer and pair again.",
        RedeemResult.WrongCode => "The code is wrong.",
        _ => $"The code was wrong {PairingCodes.MaxWrongTries} times, so it no longer works: get a new one in the admin panel.",
    };
}

/// <summary>Body of POST /api/pair.</summary>
/// <param name="Name">How the device calls itself, e.g. "Pixel 7"; shown in the admin panel.</param>
public sealed record PairRequestDto(string? Code, string? Name);

/// <summary>Response of POST /api/pair. The token is shown only here: the device keeps it, the server keeps its hash.</summary>
public sealed record PairedDto(string DeviceId, string Name, string Token);

/// <summary>A refused pairing: { "error": "The code is wrong.", "code": "wrongCode" } (also noCode, tooManyTries).</summary>
public sealed record PairRefusedDto(
    string Error,
    [property: JsonPropertyName("code")] string Code);
