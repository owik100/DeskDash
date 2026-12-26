using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Feeds;

/// <param name="Id">Made from the address, so the same feed added again has the same data key.</param>
/// <param name="Name">What the feed called itself when it was added.</param>
public sealed record Feed(string Id, string Name, string Url) : ISavedItem
{
    /// <summary>The data key of its items, "feed.1f0a22b3c4d5.items".</summary>
    [JsonIgnore]
    public string Key => $"feed.{Id}.items";

    /// <summary>The id of what is at this address: 12 characters that fit in a data key and do not give the address away.</summary>
    public static string IdOf(Uri address) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(address.AbsoluteUri)))[..12];
}

/// <summary>
/// The feeds the user added, kept in feeds.json: { "feeds": [ { "id", "name", "url" } ] }. An address does not fit in a
/// data key and can hold a password, so widgets have only the feed's id.
/// </summary>
public sealed partial class FeedList(string path, ILogger<FeedList> logger) : SavedList<Feed>(path, "feeds", Max, logger)
{
    public const int Max = 50;

    /// <summary>Adds the feed; one with this address already there is returned as it is. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="InvalidDataException">feeds.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">feeds.json can't be written.</exception>
    public Feed? Add(Uri address, string name) => Add(new Feed(Feed.IdOf(address), name, address.AbsoluteUri));

    /// <summary>The id in a data key; false for a key of something else.</summary>
    public static bool TryParseKey(string key, out string id)
    {
        var match = KeyRegex().Match(key);
        id = match.Groups["id"].Value;
        return match.Success;
    }

    protected override IEnumerable<Feed> Read(string text)
    {
        var feeds = JsonSerializer.Deserialize<FeedsFile>(text, JsonOptions)?.Feeds ?? [];
        return feeds.Any(f => f is null || !TryParseKey(f.Key, out _) || string.IsNullOrEmpty(f.Name) || !Uri.TryCreate(f.Url, UriKind.Absolute, out _))
            ? throw new JsonException("Every feed needs an id of 12 characters, a name and a url.")
            : feeds;
    }

    protected override void Write(Stream stream, IReadOnlyList<Feed> items) => JsonSerializer.Serialize(stream, new FeedsFile(items), JsonOptions);

    [GeneratedRegex(@"^feed\.(?<id>[0-9a-f]{12})\.items\z", RegexOptions.ExplicitCapture)]
    private static partial Regex KeyRegex();

    private sealed record FeedsFile(IReadOnlyList<Feed>? Feeds);
}
