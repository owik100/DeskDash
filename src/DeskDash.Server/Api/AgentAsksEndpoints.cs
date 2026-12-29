using System.Text.Json.Serialization;
using DeskDash.Core.Agents;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using DeskDash.Server.Api.Admin;

namespace DeskDash.Server.Api;

/// <summary>
/// What Claude Code, Codex and OpenCode on this computer ask the user, and ask to be allowed: /api/hooks/claude takes it from
/// Claude Code itself and holds each until it is answered; /api/ai/asks gives that of all to the devices allowed to answer,
/// each what it may, and takes the answer.
/// </summary>
public static class AgentAsksEndpoints
{
    private const int MaxQuestionBytes = 256 * 1024;
    private const int MaxAnswerBytes = 16 * 1024;

    public static IEndpointRouteBuilder MapAgentAsks(this IEndpointRouteBuilder app)
    {
        app.MapPost(ClaudeCodeHook.Route, HoldAsync)
            .WithTags("AI")
            .WithName("ClaudeCodeHook")
            .WithSummary("For the hook of Claude Code on this computer: holds its question until a device answers; 204 when none does");

        app.MapGet("/api/ai/asks", (HttpContext context, AgentAsks asks, DeviceRegistry devices) =>
                Refusal(context, devices, out var device) ?? Results.Ok(asks.Pending.Where(a => May(device!, a)).Select(AgentAskDto.From)))
            .WithTags("AI")
            .WithName("GetAgentAsks")
            .WithSummary("The questions of AI programs on the PC that wait for an answer, for a device allowed to answer them; the data key ai.asks says when they change")
            .WithDescription("One with permission asks to be allowed something: permission.what is all of it, and the answer is Allow or Deny. Each device gets only what it may answer.")
            .AddEndpointFilter(DeviceAccessFilter.Reading(app.ServiceProvider))
            .Produces<IEnumerable<AgentAskDto>>()
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden);

        app.MapPost("/api/ai/asks/{id}", AnswerAsync)
            .WithTags("AI")
            .WithName("AnswerAgentAsk")
            .WithSummary("Answer a question")
            .WithDescription("{ \"answers\": [[\"React\"]] }: for each question the labels chosen, one unless it takes more. 410 when it was answered on the PC meanwhile.")
            .AddEndpointFilter(DeviceAccessFilter.Acting(app.ServiceProvider))
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<AccessRefusedDto>(StatusCodes.Status403Forbidden)
            .Produces<ErrorDto>(StatusCodes.Status410Gone)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);
        return app;
    }

    private static async Task<IResult> HoldAsync(
        HttpContext context, AgentAsks asks, DeviceRegistry devices, IHostApplicationLifetime lifetime, ILogger<AgentAsks> logger, CancellationToken cancellationToken)
    {
        // Programs on this computer only, and no web page open on it.
        if (AdminGuard.PageRefusal(context) is not null || string.IsNullOrEmpty(context.Request.Headers[ClaudeCodeHook.HeaderName]))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        var body = await RequestBody.ReadAsync(context.Request, MaxQuestionBytes, cancellationToken);
        if (body is null || ClaudeQuestion.Read(body) is not { } question)
        {
            return Results.NoContent();
        }

        var (what, name) = question.Permission is null ? ("something", "AI questions") : ("for a permission", "AI permissions");
        if (!devices.All().Any(d => question.Permission is null ? d.AnswersAgents : d.ApprovesAgents))
        {
            logger.LogInformation("Claude Code asks {What}, but no device may answer: turn on {Name} for one in Devices, under Permissions", what, name);
            return Results.NoContent();
        }

        logger.LogInformation("Claude Code asks {What} in {Folder}", what, question.Folder);
        // A held question must not keep the server from stopping.
        using var ends = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, lifetime.ApplicationStopping);
        try
        {
            var answers = await asks.AskAsync("claude", question.Session, question.Folder, question.Questions, ends.Token, question.Permission);
            logger.LogInformation("Claude Code has its answer {Where}", answers is null ? "on the computer" : "from a device");
            return answers is null ? Results.NoContent() : Results.Json(question.Answered(answers));
        }
        catch (OperationCanceledException)
        {
            return Results.NoContent();
        }
    }

    private static async Task<IResult> AnswerAsync(string id, HttpContext context, AgentAsks asks, DeviceRegistry devices, ILogger<AgentAsks> logger, CancellationToken cancellationToken)
    {
        if (Refusal(context, devices, out var device) is { } refused)
        {
            return refused;
        }

        var ask = await Task.Run(() => asks.Pending.FirstOrDefault(a => a.Id == id), CancellationToken.None);
        if (ask is not null && !May(device!, ask))
        {
            return NotAllowed(ask.Permission is null ? "AI questions" : "AI permissions");
        }

        var (body, refusal) = await RequestBody.ReadJsonAsync<AgentAnswerDto>(context.Request, MaxAnswerBytes, "{ \"answers\": [[\"React\"]] }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        AgentAnswerResult result;
        try
        {
            result = await Task.Run(() => asks.Answer(id, body!.Answers), CancellationToken.None);
        }
        catch (AgentSessionsException ex)
        {
            logger.LogWarning("An answer from a device was not taken: {Problem}", ex.Message);
            return Results.Json(new ErrorDto("It didn't take the answer. Answer on the PC."), statusCode: StatusCodes.Status502BadGateway);
        }

        if (result == AgentAnswerResult.Taken && ask is { Permission: not null })
        {
            logger.LogInformation("{Device} answered {Answer} to {App} in {Folder}", device!.Name, body!.Answers![0]![0], ask.App, ask.Folder);
        }

        return result switch
        {
            AgentAnswerResult.Taken => Results.NoContent(),
            AgentAnswerResult.Gone => Results.Json(new ErrorDto("It was already answered."), statusCode: StatusCodes.Status410Gone),
            _ => Results.BadRequest(new ErrorDto("Choose one of the answers to each question.")),
        };
    }

    /// <summary>Looked up now, as the panel may have changed it since the device connected.</summary>
    private static IResult? Refusal(HttpContext context, DeviceRegistry devices, out PairedDevice? device)
    {
        device = DeviceAccessFilter.IdentityOf(context)?.Device is { } known ? devices.Find(known.Id) : null;
        return device is { AnswersAgents: true } or { ApprovesAgents: true } ? null : NotAllowed("AI questions");
    }

    private static bool May(PairedDevice device, AgentAsk ask) => ask.Permission is null ? device.AnswersAgents : device.ApprovesAgents;

    private static IResult NotAllowed(string name) =>
        Results.Json(new AccessRefusedDto($"Go to Devices in DeskDash on your PC and turn on {name} under Permissions.", "notAllowed"), statusCode: StatusCodes.Status403Forbidden);
}

/// <summary>One of GET /api/ai/asks.</summary>
/// <param name="Session">The session's id in ai.sessions.</param>
/// <param name="Folder">The name of the folder it works in, without the path.</param>
/// <param name="Permission">What it wants to do, when it asks to be allowed; left out for a question.</param>
public sealed record AgentAskDto(
    string Id,
    string App,
    string Session,
    string? Folder,
    long At,
    IReadOnlyList<AgentAskQuestion> Questions,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AgentAskPermission? Permission)
{
    public static AgentAskDto From(AgentAsk ask) => new(ask.Id, ask.App, ask.Session, ask.Folder, ask.At.ToUnixTimeSeconds(), ask.Questions, ask.Permission);
}

/// <summary>Body of POST /api/ai/asks/{id}.</summary>
public sealed record AgentAnswerDto(IReadOnlyList<IReadOnlyList<string>?>? Answers);
