using DeskDash.Core.Agents;
using DeskDash.Server.Hosting;
using Microsoft.AspNetCore.Hosting.Server;

namespace DeskDash.Server.Api.Admin;

/// <summary>/api/admin/claude: whether Claude Code on this computer brings its questions to DeskDash.</summary>
public static class AdminClaudeEndpoints
{
    private const int MaxBodyBytes = 1024;

    public static void MapClaude(this IEndpointRouteBuilder group)
    {
        group.MapGet("/claude", (IAgentHook hook, IServer server) => Answer(hook, server, _ => { }))
            .WithName("GetClaude")
            .WithSummary("Whether questions of Claude Code can be answered from devices")
            .Produces<ClaudeDto>()
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);

        group.MapPut("/claude", async (HttpRequest request, IAgentHook hook, IServer server, CancellationToken cancellationToken) =>
            {
                var (body, refusal) = await RequestBody.ReadJsonAsync<ClaudeChangeDto>(request, MaxBodyBytes, "{ \"on\": true }", cancellationToken);
                if (refusal is not null)
                {
                    return refusal;
                }

                return body!.On is not { } on
                    ? Results.BadRequest(new ErrorDto("Send { \"on\": true } or { \"on\": false }."))
                    : Answer(hook, server, port =>
                    {
                        if (on)
                        {
                            hook.TurnOn(port);
                        }
                        else
                        {
                            hook.TurnOff();
                        }
                    });
            })
            .WithName("SaveClaude")
            .WithSummary("Add DeskDash's hook to Claude Code's settings, or remove it; the rest of that file stays")
            .Produces<ClaudeDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static IResult Answer(IAgentHook hook, IServer server, Action<int> change)
    {
        try
        {
            var port = ServerPort.Of(server) ?? DeskSettings.Defaults.Port;
            change(port);
            var state = hook.State(port);
            return Results.Ok(new ClaudeDto(char.ToLowerInvariant(state.ToString()[0]) + state.ToString()[1..], hook.Path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }
}

/// <param name="State">"off", "on", "outdated", "blocked" or "notInstalled".</param>
/// <param name="File">Claude Code's settings, where the hook is.</param>
public sealed record ClaudeDto(string State, string File);

public sealed record ClaudeChangeDto(bool? On);
