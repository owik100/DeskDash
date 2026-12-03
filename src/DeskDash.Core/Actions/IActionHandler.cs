using System.Text.Json;

namespace DeskDash.Core.Actions;

/// <summary>
/// One action, called by id through <see cref="ActionDispatcher"/>.
/// </summary>
public interface IActionHandler
{
    ActionInfo Info { get; }

    /// <summary>
    /// Runs the action. <paramref name="value"/> was already checked against <see cref="ActionInfo.Value"/>
    /// (type and range); it is <c>default</c> (ValueKind Undefined) when the action takes no value.
    /// Expected failures throw <see cref="Platform.PlatformException"/> or return <see cref="ActionOutcome.Fail"/>.
    /// </summary>
    ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken);
}
