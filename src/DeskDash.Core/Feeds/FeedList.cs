using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using DeskDash.Core.Runtime;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Feeds;

/// <param name="Id">Made from the address, so the same feed added again has the same data key.</param>
/// <param name="Name">What the feed called itself when it was added.</param>
public sealed record Feed(string Id, string Name, string Url)
{
    /// <summary>The data key of its items, "feed.1f0a22b3c4d5.items".</summary>
    [JsonIgnore]
    public string Key => $"feed.{Id}.items";
}

/// <summary>
/// The feeds the user added, kept in feeds.json: { "feeds": [ { "id", "name", "url" } ] }. An address does not fit in a
/// data key and can hold a password, so widgets have only the feed's id. Read once, at first use; every change is written
/// at once. A file that can't be read is never overwritten: changes throw until it is fixed and the server restarted.
/// </summary>
public sealed partial class FeedList(string path, ILogger<FeedList> logger)
{
    public const int Max = 50;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly Lock _gate = new();
    private List<Feed>? _feeds;
    private string? _fileError;

    public string Path { get; } = System.IO.Path.GetFullPath(path);

    /// <summary>The first added first.</summary>
    public IReadOnlyList<Feed> All()
    {
        lock (_gate)
        {
            return [.. Load()];
        }
    }

    public Feed? Find(string id)
    {
        lock (_gate)
        {
            return Load().Find(f => f.Id == id);
        }
    }

    /// <summary>Adds the feed; one with this address already there is returned as it is. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="InvalidDataException">feeds.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">feeds.json can't be written.</exception>
    public Feed? Add(Uri address, string name)
    {
        var url = address.AbsoluteUri;
        var id = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(url)))[..12];
        lock (_gate)
        {
            var feeds = Writable();
            if (feeds.Find(f => f.Id == id) is { } known)
            {
                return known;
            }

            if (feeds.Count >= Max)
            {
                return null;
            }

            var feed = new Feed(id, name, url);
            Save([.. feeds, feed]);
            return feed;
        }
    }

    /// <summary>False when there is no such feed.</summary>
    /// <exception cref="InvalidDataException">feeds.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">feeds.json can't be written.</exception>
    public bool Remove(string id)
    {
        lock (_gate)
        {
            var feeds = Writable();
            var left = feeds.Where(f => f.Id != id).ToList();
            if (left.Count == feeds.Count)
            {
                return false;
            }

            Save(left);
            return true;
        }
    }

    /// <summary>The id in a data key; false for a key of something else.</summary>
    public static bool TryParseKey(string key, out string id)
    {
        var match = KeyRegex().Match(key);
        id = match.Groups["id"].Value;
        return match.Success;
    }

    [GeneratedRegex(@"^feed\.(?<id>[0-9a-f]{12})\.items\z", RegexOptions.ExplicitCapture)]
    private static partial Regex KeyRegex();

    private List<Feed> Writable()
    {
        var feeds = Load();
        return _fileError is null ? feeds : throw new InvalidDataException($"{_fileError} Fix or delete the file, then restart the server.");
    }

    private List<Feed> Load()
    {
        if (_feeds is not null)
        {
            return _feeds;
        }

        _feeds = [];
        try
        {
            if (File.Exists(Path) && File.ReadAllText(Path) is var text && !string.IsNullOrWhiteSpace(text))
            {
                var feeds = JsonSerializer.Deserialize<FeedsFile>(text, JsonOptions)?.Feeds ?? [];
                if (feeds.Any(f => f is null || !TryParseKey(f.Key, out _) || string.IsNullOrEmpty(f.Name) || !Uri.TryCreate(f.Url, UriKind.Absolute, out _)))
                {
                    throw new JsonException("Every feed needs an id of 12 characters, a name and a url.");
                }

                _feeds = [.. feeds.DistinctBy(f => f.Id)];
            }
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            _fileError = $"{Path} can't be read, so there are no feeds: {ex.Message}";
            logger.LogError("{Error}", _fileError);
        }

        return _feeds;
    }

    private void Save(List<Feed> feeds)
    {
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        var temp = Path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
        {
            JsonSerializer.Serialize(stream, new FeedsFile(feeds), JsonOptions);
            stream.Flush(flushToDisk: true);
        }

        FileReplace.Move(temp, Path);
        _feeds = feeds;
    }

    private sealed record FeedsFile(IReadOnlyList<Feed>? Feeds);
}
