using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Shortcuts;

namespace DeskDash.Core.Providers;

/// <summary>
/// shortcuts.press { "value": id }: presses the keys of a shortcut of <see cref="ShortcutList"/> on this computer. Strong:
/// only for a device allowed it in the panel.
/// </summary>
public sealed class PressShortcutAction(ShortcutList shortcuts, IKeyboard keyboard) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "shortcuts.press",
        "Press a keyboard shortcut on the PC: the id of one added in the panel; the window in front gets it",
        new ActionValue(DataValueType.String),
        Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        if (shortcuts.Find(value.GetString()!) is not { } shortcut || KeyChord.Parse(shortcut.Keys) is not { } keys)
        {
            return ActionOutcome.Fail(ActionErrorCode.Failed, "This shortcut was removed from the list on the PC");
        }

        try
        {
            // The keys are held for a moment; not on the connection's thread.
            await Task.Run(() => keyboard.Press(keys), cancellationToken);
            return ActionOutcome.Success;
        }
        catch (PlatformException ex)
        {
            return ActionOutcome.Fail(ActionErrorCode.Failed, $"{shortcut.Name}: {ex.Message}");
        }
    }
}

/// <summary>
/// shortcuts.list: the shortcuts a device may press, looked at every 2 s while a widget shows them. Not in the catalog: a
/// widget is made of those chosen in the editor.
/// </summary>
public sealed class ShortcutsProvider(ShortcutList shortcuts) : IDataProvider
{
    public const string Key = "shortcuts.list";

    public string Name => "shortcuts";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            Key,
            DataValueType.List,
            "The keyboard shortcuts that can be pressed on the PC with shortcuts.press: [{ id, name, keys, icon }]; keys as Ctrl+Shift+M, "
                + "icon the name of a picture the app has (null: none)",
            Cost: DataCost.OnDemand,
            Listed: false),
    ];

    public TimeSpan Interval => TimeSpan.FromSeconds(2);

    public void Collect(IDataStore store) => store.Publish(new Dictionary<string, JsonNode?>
    {
        [Key] = new JsonArray([.. shortcuts.All().Select(s => new JsonObject { ["id"] = s.Id, ["name"] = s.Name, ["keys"] = s.Keys, ["icon"] = s.Icon })]),
    });
}
