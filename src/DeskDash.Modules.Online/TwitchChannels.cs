using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Channels on Twitch by its API, through the user's connected account (<see cref="TwitchAccount"/>). Twitch tells anyone
/// signed in how many follow a channel, exactly, one channel a request; who they are it tells only its owner.
/// </summary>
public sealed partial class TwitchChannels : IChannelSource, IDisposable
{
    private const string Url = "https://api.twitch.tv/helix/";

    private readonly TwitchAccount _account;
    private readonly WebService _service;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    public TwitchChannels(TwitchAccount account, HttpMessageHandler? handler = null)
    {
        _account = account;
        _service = new WebService("Twitch", "message", (message, inner) => new ChannelException(message, inner), handler);
    }

    private sealed record User(string Id, string Login, string Name);

    public string Service => "twitch";

    public void Dispose() => _service.Dispose();

    public async Task<FoundChannel?> FindAsync(string text, CancellationToken cancellationToken)
    {
        if (ParseAddress(text) is not { } login)
        {
            return null;
        }

        var users = await AskAsync($"users?login={login}", Users, cancellationToken);
        return users.Select(u => new FoundChannel(u.Id, u.Name)).FirstOrDefault();
    }

    public async Task<IReadOnlyDictionary<string, ChannelReport>> GetAsync(IReadOnlyList<string> serviceIds, CancellationToken cancellationToken)
    {
        // The names first: it also tells which are still there.
        var users = await AskAsync($"users?{string.Join('&', serviceIds.Select(id => $"id={Uri.EscapeDataString(id)}"))}", Users, cancellationToken);
        var reports = await Task.WhenAll(users.Select(async user =>
        {
            var followers = await AskAsync($"channels/followers?broadcaster_id={user.Id}&first=1", root => root.GetProperty("total").GetInt64(), cancellationToken);
            return (user.Id, Report: new ChannelReport(user.Name, new Uri($"https://www.twitch.tv/{user.Login}"), followers, null, null));
        }));
        return reports.ToDictionary(r => r.Id, r => r.Report);
    }

    /// <summary>
    /// The name of a channel, typed alone or in an address of its page, "twitch.tv/name"; null for anything else.
    /// </summary>
    public static string? ParseAddress(string text)
    {
        text = text.Trim();
        if (!text.Contains('/'))
        {
            text = text.TrimStart('@');
            return LoginRegex().IsMatch(text) ? text.ToLowerInvariant() : null;
        }

        if (!Uri.TryCreate(text.Contains("://", StringComparison.Ordinal) ? text : $"https://{text}", UriKind.Absolute, out var url)
            || url.Scheme is not ("http" or "https")
            || !(url.Host is "twitch.tv" || url.Host.EndsWith(".twitch.tv", StringComparison.Ordinal)))
        {
            return null;
        }

        // The other pages: twitch.tv/videos/123, twitch.tv/directory.
        return url.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries) is [var name, ..] && LoginRegex().IsMatch(name)
            && name.ToLowerInvariant() is var login and not ("videos" or "directory" or "settings" or "search")
            ? login
            : null;
    }

    private async Task<T> AskAsync<T>(string path, Func<JsonElement, T> read, CancellationToken cancellationToken)
    {
        var token = await _account.TokenAsync(null, cancellationToken);
        try
        {
            return await AskWithAsync(token);
        }
        catch (ChannelException ex) when (WebService.StatusOf(ex) == HttpStatusCode.Unauthorized)
        {
            // It can end early, as when the user changes their password.
            return await AskWithAsync(await _account.TokenAsync(token, cancellationToken));
        }

        Task<T> AskWithAsync(string token) =>
            _service.AskAsync(Url + path, read, cancellationToken, ("Client-Id", TwitchAccount.ClientId), ("Authorization", $"Bearer {token}"));
    }

    private static List<User> Users(JsonElement root) =>
        [.. root.GetProperty("data").EnumerateArray().Select(u => new User(Text(u, "id"), Text(u, "login"), Text(u, "display_name")))];

    private static string Text(JsonElement user, string name) => user.GetProperty(name).GetString() ?? "";

    [GeneratedRegex(@"^[A-Za-z0-9_]{1,25}\z")]
    private static partial Regex LoginRegex();
}
