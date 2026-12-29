using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Apps;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// obs.now from <see cref="IObsController"/>, only while a widget shows it. Read twice a second so a button pressed is
/// seen at once; the times go in whole seconds, so the value changes once a second at most.
/// </summary>
public sealed class ObsProvider(IObsController obs, AppList apps) : IDataProvider
{
    public const string Key = "obs.now";

    public string Name => "obs";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            Key,
            DataValueType.Object,
            "OBS Studio: { state, message, stream: { active, reconnecting, seconds }, record: { active, paused, seconds }, scene, scenes, sounds: [{ name, muted, mic }] }; "
                + "state is ready, off (OBS doesn't run) or setup (message says what to do), and only ready has the rest; scenes are the names obs.setScene takes, sounds the sources obs.setMute mutes; "
                + "off has app, the id apps.open starts OBS with, when the user added it to the apps",
            Cost: DataCost.OnDemand,
            // Of use only to the widget made for it, which goes by the action being there.
            Listed: false),
    ];

    public TimeSpan Interval => TimeSpan.FromMilliseconds(500);

    public void Collect(IDataStore store) => store.Publish(new Dictionary<string, JsonNode?> { [Key] = Read() });

    /// <summary>"off" when there is just no OBS to talk to, "setup" when the user has something to do.</summary>
    public static string StateOf(ObsProblem problem) => problem == ObsProblem.NotRunning ? "off" : "setup";

    /// <summary>OBS among the apps a device may open: by its program, or else by the name the user sees.</summary>
    private string? AppId()
    {
        var programs = apps.All().Where(a => a.Kind != AppKind.Web).ToList();
        return (programs.Find(a => a.Target.EndsWith("obs64.exe", StringComparison.OrdinalIgnoreCase))
            ?? programs.Find(a => a.Name.Equals("OBS", StringComparison.OrdinalIgnoreCase) || a.Name.StartsWith("OBS ", StringComparison.OrdinalIgnoreCase)))?.Id;
    }

    private JsonObject Read()
    {
        ObsStatus status;
        try
        {
            // This loop is the provider's own, and every step of the connection has its time limit.
            status = obs.GetStatusAsync(CancellationToken.None).GetAwaiter().GetResult();
        }
        catch (ObsException ex)
        {
            var answer = new JsonObject { ["state"] = StateOf(ex.Problem), ["message"] = ex.Message };
            if (ex.Problem == ObsProblem.NotRunning && AppId() is { } id)
            {
                answer["app"] = id;
            }

            return answer;
        }

        return new JsonObject
        {
            ["state"] = "ready",
            ["stream"] = new JsonObject { ["active"] = status.Stream.Active, ["reconnecting"] = status.Stream.Halted, ["seconds"] = status.Stream.Seconds },
            ["record"] = new JsonObject { ["active"] = status.Record.Active, ["paused"] = status.Record.Halted, ["seconds"] = status.Record.Seconds },
            ["scene"] = status.Scene,
            ["scenes"] = new JsonArray([.. status.Scenes.Select(s => (JsonNode)s)]),
            ["sounds"] = new JsonArray([.. status.Sounds.Select(s => new JsonObject { ["name"] = s.Name, ["muted"] = s.Muted, ["mic"] = s.Microphone })]),
        };
    }
}

/// <summary>
/// obs.setStream { "value": true }. Strong, as the others: whoever may use it can put this screen on the internet. It says
/// which way, so a press repeated or late never does the opposite.
/// </summary>
public sealed class ObsStreamAction(IObsController obs) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "obs.setStream", "Start (true) or stop (false) the stream in OBS", new ActionValue(DataValueType.Bool), ActionConfirm.Hold, Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        await obs.SetStreamingAsync(value.GetBoolean(), cancellationToken);
        return ActionOutcome.Success;
    }
}

/// <summary>obs.setRecord { "value": true }.</summary>
public sealed class ObsRecordAction(IObsController obs) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "obs.setRecord", "Start (true) or stop (false) the recording in OBS", new ActionValue(DataValueType.Bool), Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        await obs.SetRecordingAsync(value.GetBoolean(), cancellationToken);
        return ActionOutcome.Success;
    }
}

/// <summary>obs.setPause { "value": true }.</summary>
public sealed class ObsPauseAction(IObsController obs) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "obs.setPause", "Pause (true) the recording in OBS or go on with it (false)", new ActionValue(DataValueType.Bool), Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        await obs.SetRecordingPausedAsync(value.GetBoolean(), cancellationToken);
        return ActionOutcome.Success;
    }
}

/// <summary>obs.setMute { "value": { "name": "Mic/Aux", "muted": true } }.</summary>
public sealed class ObsMuteAction(IObsController obs) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "obs.setMute", "Mute a source of sound in OBS or let it be heard: { name, muted }, a name of obs.now's sounds", new ActionValue(DataValueType.Object), Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        if (!value.TryGetProperty("name", out var name) || name.ValueKind != JsonValueKind.String
            || !value.TryGetProperty("muted", out var muted) || muted.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        {
            return ActionOutcome.Fail(ActionErrorCode.InvalidArguments, "\"value\" of obs.setMute must be { \"name\": \"...\", \"muted\": true }");
        }

        await obs.SetMutedAsync(name.GetString()!, muted.GetBoolean(), cancellationToken);
        return ActionOutcome.Success;
    }
}

/// <summary>obs.setScene { "value": name }.</summary>
public sealed class ObsSceneAction(IObsController obs) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "obs.setScene", "Put a scene on air in OBS, by its name (obs.now has them)", new ActionValue(DataValueType.String), Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        await obs.SetSceneAsync(value.GetString()!, cancellationToken);
        return ActionOutcome.Success;
    }
}
