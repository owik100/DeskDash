using System.Text.Json.Nodes;

namespace DeskDash.Core.Platform;

/// <summary>News feeds (RSS, Atom) from any address on the internet or the home network.</summary>
public interface IFeedSource
{
    /// <summary>The newest items of a feed. Throws <see cref="FeedException"/> when there is no answer or it is no feed.</summary>
    Task<FeedReport> GetAsync(Uri address, CancellationToken cancellationToken);

    /// <summary>
    /// The feed at an address the user gave: of a web page, the feed the page names. Throws <see cref="FeedException"/>
    /// when there is none.
    /// </summary>
    Task<FoundFeed> FindAsync(Uri address, CancellationToken cancellationToken);
}

/// <summary>There is no feed to read; the message says why, for the log and the panel.</summary>
public sealed class FeedException(string message, Exception? inner = null) : OnlineException(message, inner);

/// <param name="Address">Where the feed is: another address than the one asked for when that was a web page.</param>
/// <param name="Title">What the feed calls itself.</param>
public sealed record FoundFeed(Uri Address, string Title);

/// <param name="Title">What the feed calls itself, or its host.</param>
/// <param name="Items">The newest first.</param>
public sealed record FeedReport(string Title, IReadOnlyList<FeedItem> Items)
{
    /// <summary>The value of the feed's data key; times are Unix seconds. Without the feed's address, which can hold a password.</summary>
    /// <param name="at">When the feed was read.</param>
    public JsonObject ToJson(DateTimeOffset at) => new()
    {
        ["at"] = at.ToUnixTimeSeconds(),
        ["title"] = Title,
        ["items"] = new JsonArray([.. Items.Select(item => new JsonObject
        {
            ["title"] = item.Title,
            ["link"] = item.Link?.AbsoluteUri,
            ["at"] = item.At?.ToUnixTimeSeconds(),
        })]),
    };
}

/// <param name="Title">Plain text in one line.</param>
/// <param name="Link">The article, http or https; null when the feed gives none.</param>
/// <param name="At">When it was published; null when the feed does not say.</param>
public sealed record FeedItem(string Title, Uri? Link, DateTimeOffset? At);
