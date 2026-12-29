using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Apps;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// apps.open { "value": id }: opens an app or a web page of <see cref="AppList"/> on this computer. A running app comes to
/// the front instead of starting again. Strong: only for a device allowed it in the panel.
/// </summary>
public sealed class OpenAppAction(AppList apps, IAppLauncher launcher, ILinkOpener links) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "apps.open",
        "Open an app or a web page on the PC: the id of one added in the panel; an app that runs already comes to the front",
        new ActionValue(DataValueType.String),
        Class: ActionClass.Strong);

    public async ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        if (apps.Find(value.GetString()!) is not { } app)
        {
            return ActionOutcome.Fail(ActionErrorCode.Failed, "This app was removed from the list on the PC");
        }

        try
        {
            // Starting can take seconds; not on the connection's thread.
            await Task.Run(() => Open(app), cancellationToken);
            return ActionOutcome.Success;
        }
        catch (PlatformException ex)
        {
            return ActionOutcome.Fail(ActionErrorCode.Failed, $"{app.Name}: {ex.Message}");
        }
    }

    private void Open(SavedApp app)
    {
        if (app.Kind == AppKind.Web)
        {
            links.Open(new Uri(app.Target));
        }
        else if (!AppsProvider.HasRunning(app) || !launcher.Show(app.Target))
        {
            launcher.Start(app.Target, app.Arguments);
        }
    }
}
