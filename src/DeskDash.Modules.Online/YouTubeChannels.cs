using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Channels on YouTube by its Data API v3, with the user's own key. All YouTube gets is the key and which channels. A
/// request costs 1 of the 10,000 units a key has a day, for up to 50 channels at once.
/// </summary>
public sealed partial class YouTubeChannels : IChannelSource, IYouTubeKeyCheck, IDisposable
{
    private const string Url = "https://youtube.googleapis.com/youtube/v3/channels";

    private readonly Func<string?> _key;
    private readonly WebService _service;

    /// <param name="key">The key saved now; null: none yet.</param>
    /// <param name="handler">For tests; null uses a normal connection.</param>
    public YouTubeChannels(Func<string?> key, HttpMessageHandler? handler = null)
    {
        _key = key;
        // Google puts links in some of its messages.
        _service = new WebService("YouTube", "error", (message, inner) => new ChannelException(TagRegex().Replace(message, ""), inner), handler);
    }

    public string Service => "youtube";

    public void Dispose() => _service.Dispose();

    public async Task<FoundChannel?> FindAsync(string text, CancellationToken cancellationToken)
    {
        if (ParseAddress(text) is not { } address)
        {
            return null;
        }

        var query = $"part=snippet&{address.Filter}={Uri.EscapeDataString(address.Value)}&fields=items(id,snippet(title))";
        return await AskAsync(query, SavedKey(), root => Items(root).Select(c => new FoundChannel(Id(c), Title(c))).FirstOrDefault(), cancellationToken);
    }

    public async Task<IReadOnlyDictionary<string, ChannelReport>> GetAsync(IReadOnlyList<string> serviceIds, CancellationToken cancellationToken)
    {
        var ids = Uri.EscapeDataString(string.Join(',', serviceIds));
        var query = $"part=snippet,statistics&id={ids}&maxResults=50&fields=items(id,snippet(title),statistics)";
        return await AskAsync(query, SavedKey(), root => Items(root).ToDictionary(Id, Report), cancellationToken);
    }

    public Task CheckKeyAsync(string key, CancellationToken cancellationToken) =>
        AskAsync("part=id&forHandle=YouTube&fields=items(id)", key, root => Items(root).Count(), cancellationToken);

    /// <summary>
    /// How to ask for the channel in an address of its page (youtube.com/@name, /channel/UC..., /user/name, /c/name), in
    /// "@name", or in a name or an id alone. Null for anything else, such as the address of a video.
    /// </summary>
    public static (string Filter, string Value)? ParseAddress(string text)
    {
        text = text.Trim();
        if (!text.Contains('/'))
        {
            return ByName(text);
        }

        if (!Uri.TryCreate(text.Contains("://", StringComparison.Ordinal) ? text : $"https://{text}", UriKind.Absolute, out var url)
            || url.Scheme is not ("http" or "https")
            || !(url.Host is "youtube.com" || url.Host.EndsWith(".youtube.com", StringComparison.Ordinal)))
        {
            return null;
        }

        var parts = url.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries).Select(Uri.UnescapeDataString).ToArray();
        return parts switch
        {
            [['@', ..] name, ..] => ByName(name),
            ["channel", var id, ..] when IdRegex().IsMatch(id) => ("id", id),
            ["user", var name, ..] when NameRegex().IsMatch(name) => ("forUsername", name),
            // An old custom address; most became the channel's @name.
            ["c", var name, ..] => ByName(name),
            _ => null,
        };
    }

    private static (string, string)? ByName(string text) =>
        IdRegex().IsMatch(text) ? ("id", text) : NameRegex().IsMatch(text) ? ("forHandle", text) : null;

    private string SavedKey() => _key() ?? throw new ChannelException("YouTube needs your own API key first: add it under Settings → Data sources.");

    private Task<T> AskAsync<T>(string query, string key, Func<JsonElement, T> read, CancellationToken cancellationToken) =>
        // In a header: an address ends up in logs.
        _service.AskAsync($"{Url}?{query}", read, cancellationToken, ("X-Goog-Api-Key", key));

    /// <summary>Left out of the answer when there is no such channel.</summary>
    private static IEnumerable<JsonElement> Items(JsonElement root) => root.TryGetProperty("items", out var items) ? items.EnumerateArray() : [];

    private static string Id(JsonElement channel) => channel.GetProperty("id").GetString() ?? "";

    private static string Title(JsonElement channel) => JsonParts.Text(channel.GetProperty("snippet"), "title") ?? "";

    private static ChannelReport Report(JsonElement channel)
    {
        var numbers = channel.GetProperty("statistics");
        var hidden = numbers.TryGetProperty("hiddenSubscriberCount", out var flag) && flag.ValueKind == JsonValueKind.True;
        return new ChannelReport(Title(channel), new Uri($"https://www.youtube.com/channel/{Id(channel)}"), hidden ? null : Count(numbers, "subscriberCount"), Count(numbers, "viewCount"), Count(numbers, "videoCount"));
    }

    /// <summary>Numbers come as texts: "123000".</summary>
    private static long? Count(JsonElement numbers, string name) =>
        long.TryParse(JsonParts.Text(numbers, name), NumberStyles.None, CultureInfo.InvariantCulture, out var count) ? count : null;

    [GeneratedRegex(@"^UC[A-Za-z0-9_-]{22}\z")]
    private static partial Regex IdRegex();

    /// <summary>In any script: YouTube takes more than Latin letters.</summary>
    [GeneratedRegex(@"^@?[\p{L}\p{M}\p{N}_.·-]{1,100}\z")]
    private static partial Regex NameRegex();

    [GeneratedRegex("<[^>]*>")]
    private static partial Regex TagRegex();
}
