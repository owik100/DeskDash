namespace DeskDash.Core.Actions;

/// <summary>
/// Result of an action: { "ok": true } or { "ok": false, "error": "...", "code": "..." }.
/// </summary>
/// <param name="Error">Message for the user; null when <see cref="Ok"/>.</param>
/// <param name="Code">Kind of failure, so clients can react without parsing the message; null when <see cref="Ok"/>.</param>
public sealed record ActionOutcome(bool Ok, string? Error, ActionErrorCode? Code)
{
    public static ActionOutcome Success { get; } = new(true, null, null);

    public static ActionOutcome Fail(ActionErrorCode code, string error) => new(false, error, code);
}

public enum ActionErrorCode
{
    /// <summary>No action with this id.</summary>
    UnknownAction,

    /// <summary>Missing or wrong "value" (type, range).</summary>
    InvalidArguments,

    /// <summary>The action exists, but this machine can't run it now (needsSetup / unsupported).</summary>
    Unavailable,

    /// <summary>The action ran and failed for an expected reason, e.g. "No default audio output device".</summary>
    Failed,

    /// <summary>Unexpected error; details only in the server log.</summary>
    Internal,
}
