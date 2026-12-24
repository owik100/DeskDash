using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// feed.open { "value": link }: an article in this computer's browser. Only a link that one of the user's feeds has right
/// now, as the server read it: a device can't have any other page opened. So it is a light action, for browsers too.
/// </summary>
public sealed class OpenArticleAction(FeedList feeds, IDataStore store, ILinkOpener opener) : IActionHandler
{
    public ActionInfo Info { get; } = new(
        "feed.open",
        "Open an article in the browser of the PC: the link of an item that one of the news feeds has now",
        new ActionValue(DataValueType.String));

    public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
    {
        var link = value.GetString()!;
        if (!feeds.All().Any(feed => Has(store.Get(feed.Key)?.Value, link)) ||
            !Uri.TryCreate(link, UriKind.Absolute, out var address) || (address.Scheme != Uri.UriSchemeHttp && address.Scheme != Uri.UriSchemeHttps))
        {
            return ValueTask.FromResult(ActionOutcome.Fail(ActionErrorCode.Failed, "This article is not in your feeds any more"));
        }

        opener.Open(address);
        return ValueTask.FromResult(ActionOutcome.Success);
    }

    private static bool Has(JsonNode? report, string link) =>
        report?["items"] is JsonArray items && items.Any(item => item?["link"] is JsonValue has && has.TryGetValue(out string? text) && text == link);
}
