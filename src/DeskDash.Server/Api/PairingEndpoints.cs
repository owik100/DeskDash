using DeskDash.Core.Devices;
using DeskDash.Server.Hosting;

namespace DeskDash.Server.Api;

/// <summary>
/// POST /api/pair: a device exchanges the one-time code shown in the admin panel (the long code from the QR code, or
/// the 12-character manual code) for its own token. Open to every address (the phone is not paired yet); the code is
/// what proves the user allowed it. POST /api/pair/proof: manual pairing's proof that the server is the one the
/// certificate belongs to, before the phone sends the manual code.
/// </summary>
public static class PairingEndpoints
{
    private const int MaxBodyBytes = 4 * 1024;

    private const string PairShape = "{ \"code\": \"K7QM-4XPA-9TRD\", \"name\": \"Pixel 7\" }";

    private const string ProofShape = "{ \"nonce\": \"0123456789abcdef0123456789abcdef\" }";

    public static IEndpointRouteBuilder MapPairing(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/pair", PairAsync)
            .WithTags("Pairing")
            .WithName("Pair")
            .WithSummary("Exchange the pairing code from the admin panel (long from the QR code or the 12 characters) for the device's token; the code works once")
            .Produces<PairedDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        app.MapPost("/api/pair/proof", ProofAsync)
            .WithTags("Pairing")
            .WithName("PairProof")
            .WithSummary("Manual pairing: HMAC-SHA256 of the nonce and the certificate's fingerprint, keyed with the 12-character code; counts as one try")
            .Produces<PairProofDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden);
        return app;
    }

    private static async Task<IResult> PairAsync(
        HttpRequest request,
        PairingCodes codes,
        DeviceRegistry devices,
        ILogger<PairingCodes> logger,
        CancellationToken cancellationToken)
    {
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
            logger.LogWarning("Pairing refused for {Name} from {Address}: {Result}", body.Name, request.HttpContext.Connection.RemoteIpAddress, result);
            return Refused(result);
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

    private static async Task<IResult> ProofAsync(
        HttpRequest request,
        PairingCodes codes,
        ServerCertificate certificate,
        ILogger<PairingCodes> logger,
        CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<PairProofRequestDto>(request, MaxBodyBytes, ProofShape, cancellationToken);
        if (body is null)
        {
            return refusal!;
        }

        var nonce = body.Nonce?.Trim().ToLowerInvariant();
        if (nonce is not { Length: PairingCodes.NonceHexLength } || !nonce.All(char.IsAsciiHexDigit))
        {
            return Results.BadRequest(new ErrorDto(
                $"Send \"nonce\": {PairingCodes.NonceBytes} random bytes as {PairingCodes.NonceHexLength} hex characters."));
        }

        var (result, proof) = codes.Proof(nonce, certificate.Fingerprint);
        if (result != RedeemResult.Ok || proof is null)
        {
            logger.LogWarning("Pairing proof refused from {Address}: {Result}", request.HttpContext.Connection.RemoteIpAddress, result);
            return Refused(result);
        }

        return Results.Ok(new PairProofDto(proof));
    }

    private static IResult Refused(RedeemResult result) =>
        Results.Json(new AccessRefusedDto(Refusal(result), ApiNames.Of(result)), statusCode: StatusCodes.Status403Forbidden);

    private static string Refusal(RedeemResult result) => result switch
    {
        RedeemResult.NoCode => "No pairing code is waiting: open Devices in the admin panel on the computer and pair again.",
        RedeemResult.WrongCode => "The code is wrong.",
        _ => $"The code was tried {PairingCodes.MaxWrongTries} times, so it no longer works: get a new one in the admin panel.",
    };
}

/// <summary>Body of POST /api/pair.</summary>
/// <param name="Code">The long code from the QR code, or the 12-character manual code (hyphens and case are ignored).</param>
/// <param name="Name">How the device calls itself, e.g. "Pixel 7"; shown in the admin panel.</param>
public sealed record PairRequestDto(string? Code, string? Name);

/// <summary>Response of POST /api/pair. The token is shown only here: the device keeps it, the server keeps its hash.</summary>
public sealed record PairedDto(string DeviceId, string Name, string Token);

/// <summary>Body of POST /api/pair/proof.</summary>
/// <param name="Nonce">16 random bytes as 32 hex characters; the app makes them for each manual pairing.</param>
public sealed record PairProofRequestDto(string? Nonce);

/// <summary>
/// Response of POST /api/pair/proof: HMAC-SHA256 (64 lowercase hex characters) with the 12-character manual code as
/// key over the lowercase nonce hex followed by the 64-character lowercase certificate fingerprint.
/// </summary>
public sealed record PairProofDto(string Proof);
