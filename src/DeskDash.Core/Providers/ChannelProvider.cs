using System.Text.Json.Nodes;
using DeskDash.Core.Channels;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>channel.&lt;id&gt;.stats and twitch.&lt;id&gt;.stats: the followers of every channel someone watches, those of one service asked for together.</summary>
public sealed class ChannelProvider(IEnumerable<IChannelSource> sources, ChannelList channels, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<ChannelProvider> logger)
    : WatchedKeysProvider<string>(new("Channels", Interval, MaxAge, MaxChannels), store, demand, time, logger)
{
    /// <summary>About a hundred requests a day, of the ten thousand YouTube gives each key.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    /// <summary>Long: the number changes slowly. YouTube lets nobody keep it for more than 30 days.</summary>
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(1);

    /// <summary>The app counts with it too (mobile/lib/online-keys.ts).</summary>
    public const int MaxChannels = 20;

    protected override bool TryParse(string key, out string item) => ChannelList.TryParseKey(key, out item);

    /// <summary>By service, so one that does not answer keeps nothing of the others back.</summary>
    protected override object BatchOf(string item) => channels.Find(item)?.Service ?? "";

    protected override async Task<IReadOnlyDictionary<string, JsonObject>> FetchAsync(IReadOnlyList<string> items, CancellationToken cancellationToken)
    {
        // A dashboard from another PC can name a channel that was never added here.
        var known = items.Distinct().Select(channels.Find).OfType<Channel>().ToList();
        if (known.Count == 0)
        {
            throw new ChannelException("The channel is not in channels.json: it was removed, or added on another PC.");
        }

        // One removed meanwhile aside, they are all of one service (BatchOf).
        var service = known[0].Service;
        var source = sources.FirstOrDefault(s => s.Service == service) ?? throw new ChannelException($"This DeskDash knows no service called '{service}'.");
        var reports = await source.GetAsync(known.ConvertAll(c => c.ServiceId), cancellationToken);
        var at = Time.GetUtcNow();
        return known.Where(c => reports.ContainsKey(c.ServiceId)).ToDictionary(c => c.Id, c => reports[c.ServiceId].ToJson(c.Service, at));
    }
}
