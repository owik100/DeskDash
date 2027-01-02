using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using DeskDash.Core.Platform;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Channels;

/// <param name="Id">Made from the service and its own id, so the same channel added again has the same data key.</param>
/// <param name="Service">"youtube" or "twitch": where the channel is.</param>
/// <param name="ServiceId">What the service calls it, "UC...": it stays when the channel changes its name.</param>
/// <param name="Name">Its name when it was added.</param>
public sealed record Channel(string Id, string Service, string ServiceId, string Name) : ISavedItem
{
    /// <summary>
    /// The data key of its numbers, "twitch.1f0a22b3c4d5.stats", so a widget of one service takes only its channels. Those
    /// of YouTube, which was the first, are "channel.1f0a22b3c4d5.stats".
    /// </summary>
    [JsonIgnore]
    public string Key => $"{(Service == "twitch" ? "twitch" : "channel")}.{Id}.stats";

    public static string IdOf(string service, string serviceId) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"{service}:{serviceId}")))[..12];
}

/// <summary>
/// The channels whose followers a widget can show, kept in channels.json:
/// { "channels": [ { "id", "service", "serviceId", "name" } ] }.
/// </summary>
public sealed partial class ChannelList(string path, ILogger<ChannelList> logger) : SavedList<Channel>(path, "channels", Max, logger)
{
    public const int Max = 50;

    /// <summary>Adds the channel; one already there is returned as it is. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="InvalidDataException">channels.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">channels.json can't be written.</exception>
    public Channel? Add(string service, FoundChannel found) =>
        Add(new Channel(Channel.IdOf(service, found.ServiceId), service, found.ServiceId, CleanName(found.Name, 100, found.ServiceId)));

    /// <summary>The id in a data key; false for a key of something else.</summary>
    public static bool TryParseKey(string key, out string id)
    {
        var match = KeyRegex().Match(key);
        id = match.Groups["id"].Value;
        return match.Success;
    }

    protected override IEnumerable<Channel> Read(string text)
    {
        var channels = JsonSerializer.Deserialize<ChannelsFile>(text, JsonOptions)?.Channels ?? [];
        return channels.Any(c => c is null || !TryParseKey(c.Key, out _) || string.IsNullOrEmpty(c.Service) || string.IsNullOrEmpty(c.ServiceId) || string.IsNullOrEmpty(c.Name))
            ? throw new JsonException("Every channel needs an id of 12 characters, a service, a serviceId and a name.")
            : channels;
    }

    protected override void Write(Stream stream, IReadOnlyList<Channel> items) => JsonSerializer.Serialize(stream, new ChannelsFile(items), JsonOptions);

    [GeneratedRegex(@"^(channel|twitch)\.(?<id>[0-9a-f]{12})\.stats\z", RegexOptions.ExplicitCapture)]
    private static partial Regex KeyRegex();

    private sealed record ChannelsFile(IReadOnlyList<Channel>? Channels);
}
