using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Devices;

namespace DeskDash.Server.Api;

/// <summary>
/// POST /api/actions/{actionId}: runs an action by id. The body is { "value": ... }, or empty / {} for actions
/// without a value. It is read as JSON whatever the Content-Type, so simple clients (ESP32, curl -d) work as they are.
/// A minimal API on purpose: an MVC controller reads a form-encoded body (curl -d's default) itself and rejects it.
/// </summary>
public static class ActionsEndpoints
{
    private const int MaxBodyBytes = 64 * 1024;

    public static IEndpointRouteBuilder MapActions(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/actions/{actionId}", ExecuteAsync)
            .WithTags("Actions")
            .WithName("ExecuteAction")
            .WithSummary("Run an action by id")
            .WithDescription(
                "200 { ok: true }; on failure { ok: false, error, code } with 404 (unknownAction), 400 (invalidArguments " +
                "or malformed JSON), 409 (unavailable on this machine), 422 (failed, e.g. no audio device) or 500 (internal). " +
                "Paired devices only: 401 { error, code: notPaired } without a device token, 403 (readOnly) with the viewer " +
                "token, and 403 (notAllowed) for a strong action, such as opening a program, from a browser session or from a " +
                "device not allowed them in the admin panel.")
            .AddEndpointFilter(DeviceAccessFilter.Acting(app.ServiceProvider))
            .Produces<AccessRefusedDto>(StatusCodes.Status401Unauthorized)
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden);
        return app;
    }

    private static async Task<IResult> ExecuteAsync(string actionId, HttpRequest request, ActionDispatcher dispatcher, ClientAccess access, CancellationToken cancellationToken)
    {
        if (request.ContentLength > MaxBodyBytes)
        {
            return Results.Json(new ActionResultDto(false, "Body too large", ApiNames.Of(ActionErrorCode.InvalidArguments)), statusCode: StatusCodes.Status413PayloadTooLarge);
        }

        // Without an identity it is the admin panel, on this computer.
        if (DeviceAccessFilter.IdentityOf(request.HttpContext) is { } identity &&
            DeviceAccessFilter.ActionRefusal(access.AccessTo(dispatcher.ClassOf(actionId), identity)) is { } refusal)
        {
            return Results.Json(new AccessRefusedDto(refusal, "notAllowed"), statusCode: StatusCodes.Status403Forbidden);
        }

        using var reader = new StreamReader(request.Body);
        var body = await reader.ReadToEndAsync(cancellationToken);

        JsonDocument? document = null;
        try
        {
            if (!string.IsNullOrWhiteSpace(body))
            {
                try
                {
                    document = JsonDocument.Parse(body);
                }
                catch (JsonException)
                {
                    return Results.BadRequest(new ActionResultDto(false, "Body is not valid JSON; send { \"value\": ... } or nothing", ApiNames.Of(ActionErrorCode.InvalidArguments)));
                }
            }

            var outcome = await dispatcher.ExecuteAsync(actionId, document?.RootElement, cancellationToken);
            return Results.Json(ActionResultDto.From(outcome), statusCode: StatusCodeFor(outcome));
        }
        finally
        {
            document?.Dispose();
        }
    }

    private static int StatusCodeFor(ActionOutcome outcome) => outcome.Code switch
    {
        null => StatusCodes.Status200OK,
        ActionErrorCode.UnknownAction => StatusCodes.Status404NotFound,
        ActionErrorCode.InvalidArguments => StatusCodes.Status400BadRequest,
        ActionErrorCode.Unavailable => StatusCodes.Status409Conflict,
        ActionErrorCode.Failed => StatusCodes.Status422UnprocessableEntity,
        _ => StatusCodes.Status500InternalServerError,
    };
}
