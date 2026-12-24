using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>feed.&lt;id&gt;.items: the newest items of every feed someone watches, each read on its own.</summary>
public sealed class FeedProvider(IFeedSource source, FeedList feeds, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<FeedProvider> logger)
    : WatchedKeysProvider<string>(new("Feeds", Interval, MaxAge, MaxFeeds), store, demand, time, logger)
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    /// <summary>Long: yesterday's headlines are still worth reading, and each says how old it is.</summary>
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(1);

    /// <summary>The app counts with it too (mobile/lib/online-keys.ts).</summary>
    public const int MaxFeeds = 20;

    protected override bool TryParse(string key, out string item) => FeedList.TryParseKey(key, out item);

    protected override async Task<IReadOnlyDictionary<string, JsonObject>> FetchAsync(IReadOnlyList<string> items, CancellationToken cancellationToken)
    {
        var values = new Dictionary<string, JsonObject>();
        foreach (var id in items)
        {
            // A dashboard from another PC can name a feed that was never added here.
            var feed = feeds.Find(id) ?? throw new FeedException("The feed is not in feeds.json: it was removed, or added on another PC.");
            values[id] = (await source.GetAsync(new Uri(feed.Url), cancellationToken)).ToJson(Time.GetUtcNow());
        }

        return values;
    }
}
