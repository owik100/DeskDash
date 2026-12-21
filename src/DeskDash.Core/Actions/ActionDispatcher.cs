using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace DeskDash.Core.Actions;

/// <summary>
/// Runs actions by id: finds the handler, checks that the platform can run it, checks the "value" argument,
/// and turns exceptions into an <see cref="ActionOutcome"/>. The same entry point for every transport
/// (HTTP now, SignalR and WebSocket later).
/// </summary>
public sealed partial class ActionDispatcher
{
    private readonly Dictionary<string, IActionHandler> _handlers = new(StringComparer.Ordinal);
    private readonly IPlatformCapabilities _capabilities;
    private readonly ILogger<ActionDispatcher> _logger;

    public ActionDispatcher(IEnumerable<IActionHandler> handlers, IPlatformCapabilities capabilities, ILogger<ActionDispatcher>? logger = null)
    {
        _capabilities = capabilities;
        _logger = logger ?? NullLogger<ActionDispatcher>.Instance;

        foreach (var handler in handlers)
        {
            var id = handler.Info.Id;
            if (!IsValidId(id))
            {
                throw new ArgumentException($"Invalid action id '{id}'. Use dotted segments, e.g. 'audio.setVolume'.", nameof(handlers));
            }

            if (!_handlers.TryAdd(id, handler))
            {
                throw new ArgumentException($"Action '{id}' is registered twice.", nameof(handlers));
            }
        }
    }

    /// <summary>Every registered action, sorted by id.</summary>
    public IReadOnlyList<ActionInfo> Actions => _handlers.Values.Select(h => h.Info).OrderBy(i => i.Id, StringComparer.Ordinal).ToList();

    /// <summary>
    /// Action ids: dotted segments of letters, digits, "_" and "-"; each segment starts with a lowercase letter or digit.
    /// Unlike data keys, camelCase is allowed ("audio.setVolume").
    /// </summary>
    public static bool IsValidId(string? id) => id is not null && IdRegex().IsMatch(id);

    /// <summary>The platform state of an action: available, or why it isn't.</summary>
    public CapabilityStatus GetStatus(ActionInfo info) =>
        info.Feature is { } feature ? _capabilities.GetStatus(feature) : CapabilityStatus.Available;

    /// <summary>An action's class, or null when no handler is registered under that id.</summary>
    public ActionClass? ClassOf(string? actionId) =>
        actionId is not null && _handlers.TryGetValue(actionId, out var handler) ? handler.Info.Class : null;

    /// <summary>
    /// Runs the action. <paramref name="args"/> is the JSON object sent by the client ({ "value": ... });
    /// null or an empty object for actions without a value. Never throws, except on cancellation.
    /// </summary>
    public async ValueTask<ActionOutcome> ExecuteAsync(string actionId, JsonElement? args, CancellationToken cancellationToken = default)
    {
        if (!_handlers.TryGetValue(actionId, out var handler))
        {
            return ActionOutcome.Fail(ActionErrorCode.UnknownAction, $"Unknown action: {actionId}");
        }

        var info = handler.Info;
        var status = GetStatus(info);
        if (status.State != CapabilityState.Available)
        {
            return ActionOutcome.Fail(ActionErrorCode.Unavailable, $"{info.Id} is not available: {status.Reason}");
        }

        if (ReadValue(info, args, out var value) is { } argumentError)
        {
            return ActionOutcome.Fail(ActionErrorCode.InvalidArguments, argumentError);
        }

        try
        {
            var outcome = await handler.ExecuteAsync(value, cancellationToken);
            _logger.LogDebug("Action {Action}: {Outcome}", info.Id, outcome.Ok ? "ok" : outcome.Error);
            return outcome;
        }
        catch (PlatformException ex)
        {
            _logger.LogInformation("Action {Action} failed: {Message}", info.Id, ex.Message);
            return ActionOutcome.Fail(ActionErrorCode.Failed, ex.Message);
        }
        catch (ArgumentException ex)
        {
            return ActionOutcome.Fail(ActionErrorCode.InvalidArguments, ex.Message);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Action {Action} threw an unexpected exception", info.Id);
            return ActionOutcome.Fail(ActionErrorCode.Internal, $"Internal error while running {info.Id}");
        }
    }

    /// <summary>Takes "value" out of the arguments and checks it against the action's description. Returns an error or null.</summary>
    private static string? ReadValue(ActionInfo info, JsonElement? args, out JsonElement value)
    {
        value = default;
        var obj = args ?? default;
        if (obj.ValueKind is not (JsonValueKind.Object or JsonValueKind.Undefined or JsonValueKind.Null))
        {
            return "Arguments must be a JSON object, e.g. { \"value\": 40 }";
        }

        if (info.Value is not { } spec)
        {
            return null; // no value expected; anything sent is ignored
        }

        var type = JsonNamingPolicy.CamelCase.ConvertName(spec.Type.ToString());
        if (obj.ValueKind != JsonValueKind.Object || !obj.TryGetProperty("value", out var v) || v.ValueKind == JsonValueKind.Null)
        {
            return $"{info.Id} needs \"value\" ({type})";
        }

        var typeOk = spec.Type switch
        {
            DataValueType.Number => v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d),
            DataValueType.Bool => v.ValueKind is JsonValueKind.True or JsonValueKind.False,
            DataValueType.String => v.ValueKind == JsonValueKind.String && v.GetString()!.Length > 0,
            DataValueType.Object => v.ValueKind == JsonValueKind.Object,
            DataValueType.List => v.ValueKind == JsonValueKind.Array,
            _ => false,
        };
        if (!typeOk)
        {
            return $"\"value\" of {info.Id} must be a {(spec.Type == DataValueType.String ? "non-empty string" : type)}";
        }

        if (spec.Type == DataValueType.Number)
        {
            var number = v.GetDouble();
            if (number < spec.Min || number > spec.Max)
            {
                return $"\"value\" of {info.Id} must be between {Format(spec.Min, "-∞")} and {Format(spec.Max, "∞")}";
            }
        }

        value = v;
        return null;
    }

    private static string Format(double? number, string none) => number?.ToString(CultureInfo.InvariantCulture) ?? none;

    [GeneratedRegex(@"^[a-z0-9][a-zA-Z0-9_-]*(\.[a-z0-9][a-zA-Z0-9_-]*)*$")]
    private static partial Regex IdRegex();
}
