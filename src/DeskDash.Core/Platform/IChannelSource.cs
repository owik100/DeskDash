using System.Text.Json.Nodes;

namespace DeskDash.Core.Platform;

/// <summary>The public numbers of channels on a service such as YouTube: who follows them, and how much they have.</summary>
public interface IChannelSource
{
    /// <summary>"youtube" or "twitch": in the saved channels and in the values, where the app reads the words from.</summary>
    string Service { get; }

    /// <summary>
    /// The channel at an address or under a name the user typed; null when it can't be one, or there is none. Throws
    /// <see cref="ChannelException"/> when the service does not answer.
    /// </summary>
    Task<FoundChannel?> FindAsync(string text, CancellationToken cancellationToken);

    /// <summary>The numbers of these channels by the service's ids, asked for together; one it does not know is left out.</summary>
    Task<IReadOnlyDictionary<string, ChannelReport>> GetAsync(IReadOnlyList<string> serviceIds, CancellationToken cancellationToken);
}

/// <summary>Tries a key of the YouTube Data API that the user typed.</summary>
public interface IYouTubeKeyCheck
{
    /// <summary>Throws <see cref="ChannelException"/>, saying why, when YouTube does not take it.</summary>
    Task CheckKeyAsync(string key, CancellationToken cancellationToken);
}

/// <summary>There are no numbers to show; the message says why, for the log and the panel.</summary>
public sealed class ChannelException(string message, Exception? inner = null) : OnlineException(message, inner);

/// <param name="ServiceId">The service's own id of the channel, which never changes.</param>
public sealed record FoundChannel(string ServiceId, string Name);

/// <param name="Link">The channel's page: a tap on the service's icon opens it, as YouTube wants where its icon is shown.</param>
/// <param name="Followers">Subscribers on YouTube, which rounds them down to three digits; null when the channel hides them.</param>
/// <param name="Views">Null when the service does not say.</param>
/// <param name="Videos">Null when the service does not say.</param>
public sealed record ChannelReport(string Name, Uri Link, long? Followers, long? Views, long? Videos)
{
    /// <summary>The value of the channel's data key; the time is in Unix seconds.</summary>
    public JsonObject ToJson(string service, DateTimeOffset at) => new()
    {
        ["at"] = at.ToUnixTimeSeconds(),
        ["service"] = service,
        ["name"] = Name,
        ["link"] = Link.AbsoluteUri,
        ["followers"] = Followers,
        ["views"] = Views,
        ["videos"] = Videos,
    };
}
