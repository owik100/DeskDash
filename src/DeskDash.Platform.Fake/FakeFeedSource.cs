using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up headlines, a new one every half an hour; nothing is asked on the internet. Every address has a feed, but one
/// with "nothing" in it. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
public sealed class FakeFeedSource(TimeProvider time) : IFeedSource
{
    private static readonly string[] Headlines =
    [
        "A new release is out, with dark mode everywhere",
        "The city opens a bicycle bridge over the river",
        "How a small team keeps an old game alive",
        "Scientists count the birds of the whole coast",
        "Ten keyboards compared: the quiet ones win",
        "The night train is back after twelve years",
    ];

    private int _requests;

    /// <summary>When set, <see cref="GetAsync"/> returns what it returns, and throws what it throws.</summary>
    public Func<Uri, FeedReport>? Fixed { get; set; }

    /// <summary>How many times <see cref="GetAsync"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public Task<FeedReport> GetAsync(Uri address, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        try
        {
            return Task.FromResult(Fixed is { } answer ? answer(address) : MadeUp(address));
        }
        catch (Exception ex)
        {
            return Task.FromException<FeedReport>(ex);
        }
    }

    public Task<FoundFeed> FindAsync(Uri address, CancellationToken cancellationToken) =>
        address.AbsoluteUri.Contains("nothing", StringComparison.Ordinal)
            ? Task.FromException<FoundFeed>(new FeedException($"{address.Host} did not answer with an RSS or Atom feed."))
            : Task.FromResult(new FoundFeed(address, $"News of {address.Host}"));

    private FeedReport MadeUp(Uri address)
    {
        var last = time.GetUtcNow().ToUnixTimeSeconds() / 1800;
        return new FeedReport($"News of {address.Host}", Enumerable.Range(0, 20).Select(i => new FeedItem(
            Headlines[(last - i) % Headlines.Length], new Uri(address, $"/{last - i}"), DateTimeOffset.FromUnixTimeSeconds((last - i) * 1800))).ToList());
    }
}
