using System.Net;
using System.Text.Json;
using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;

namespace DeskDash.Modules.Online;

/// <summary>
/// The connection to the user's Twitch account by Twitch's "device code" sign-in, and the access token its API needs. The
/// token lasts about 4 hours and is kept only in memory; the one that gets the next is in <see cref="TwitchTokenStore"/>.
/// </summary>
public sealed class TwitchAccount : ITwitchAccount, IDisposable
{
    /// <summary>DeskDash as registered with Twitch. Not a secret: an app of the "public" type has none.</summary>
    public const string ClientId = "c5hv5jv9v6hq898ow63zqe0dzf53t9";

    private const string Url = "https://id.twitch.tv/oauth2/";

    /// <summary>Twitch wants a token in use looked at every hour: the user may have disconnected DeskDash there.</summary>
    private static readonly TimeSpan CheckEvery = TimeSpan.FromHours(1);

    private readonly TwitchTokenStore _store;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly WebService _service;

    /// <summary>For what is below. Never held over a request.</summary>
    private readonly Lock _gate = new();

    /// <summary>One at a time changes the tokens: Twitch takes a refresh token only once.</summary>
    private readonly SemaphoreSlim _turn = new(1, 1);

    private Waiting? _waiting;
    private string? _problem;
    private Access? _access;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    public TwitchAccount(TwitchTokenStore store, TimeProvider time, ILogger<TwitchAccount> logger, HttpMessageHandler? handler = null)
    {
        _store = store;
        _time = time;
        _logger = logger;
        _service = new WebService("Twitch", "message", (message, inner) => new ChannelException(message, inner), handler);
    }

    private sealed record Access(string Token, DateTimeOffset Ends, DateTimeOffset CheckedAt);

    private sealed record Tokens(string Access, string Refresh, TimeSpan Lasts);

    private sealed record Waiting(TwitchCode Code, string Device, TimeSpan Interval, DateTimeOffset Ends)
    {
        public CancellationTokenSource Stop { get; } = new();
    }

    public TwitchState State
    {
        get
        {
            lock (_gate)
            {
                return new TwitchState(_store.Current is not null, _waiting?.Code, _problem);
            }
        }
    }

    public void Dispose()
    {
        StopWaiting();
        _service.Dispose();
    }

    public async Task<TwitchState> ConnectAsync(Action connected, CancellationToken cancellationToken)
    {
        if (State is { Code: not null } already)
        {
            return already;
        }

        // No scopes: what is public is enough.
        var waiting = await _service.PostAsync(Url + "device", new Dictionary<string, string> { ["client_id"] = ClientId, ["scopes"] = "" }, Read, cancellationToken);
        StopWaiting();
        lock (_gate)
        {
            _waiting = waiting;
            _problem = null;
        }

        _ = WaitAsync(waiting, connected);
        return State;
    }

    public async Task DisconnectAsync(CancellationToken cancellationToken)
    {
        StopWaiting();
        await _turn.WaitAsync(cancellationToken);
        try
        {
            string? token;
            lock (_gate)
            {
                token = _access?.Token;
                _store.Save(null);
                _access = null;
                _problem = null;
            }

            if (token is not null)
            {
                await _service.PostAsync(Url + "revoke", new Dictionary<string, string> { ["client_id"] = ClientId, ["token"] = token }, _ => true, cancellationToken);
            }
        }
        catch (ChannelException ex)
        {
            // It is forgotten here; what Twitch still has ends by itself in a few hours.
            _logger.LogInformation("Twitch was not told that DeskDash disconnected: {Problem}", ex.Message);
        }
        finally
        {
            _turn.Release();
        }
    }

    /// <summary>A token for Twitch's API. Throws <see cref="ChannelException"/> when no account is connected, or Twitch gives none.</summary>
    /// <param name="refused">The one Twitch has just refused: another is needed.</param>
    internal async Task<string> TokenAsync(string? refused, CancellationToken cancellationToken)
    {
        await _turn.WaitAsync(cancellationToken);
        try
        {
            if (_access is { } access && access.Token != refused && access.Ends > _time.GetUtcNow() && await IsGoodAsync(access, cancellationToken))
            {
                return access.Token;
            }

            var refresh = _store.Current ?? throw new ChannelException("Twitch needs your account first: connect it under Settings → Data sources.");
            try
            {
                var form = new Dictionary<string, string> { ["client_id"] = ClientId, ["grant_type"] = "refresh_token", ["refresh_token"] = refresh };
                // Not to be cancelled: Twitch takes the old one only once, and the new one would be lost.
                return Keep(await _service.PostAsync(Url + "token", form, ReadTokens, CancellationToken.None));
            }
            catch (ChannelException ex) when (WebService.StatusOf(ex) is HttpStatusCode.BadRequest or HttpStatusCode.Unauthorized)
            {
                const string ended = "Twitch has ended the connection, as it does after 30 days without use. Connect it again under Settings → Data sources.";
                lock (_gate)
                {
                    _access = null;
                    _problem = ended;
                    _store.Save(null);
                }

                throw new ChannelException(ended, ex);
            }
        }
        finally
        {
            _turn.Release();
        }
    }

    private async Task<bool> IsGoodAsync(Access access, CancellationToken cancellationToken)
    {
        var now = _time.GetUtcNow();
        if (now - access.CheckedAt < CheckEvery)
        {
            return true;
        }

        try
        {
            await _service.AskAsync(Url + "validate", _ => true, cancellationToken, ("Authorization", $"OAuth {access.Token}"));
            lock (_gate)
            {
                _access = access with { CheckedAt = now };
            }

            return true;
        }
        catch (ChannelException ex) when (WebService.StatusOf(ex) == HttpStatusCode.Unauthorized)
        {
            return false;
        }
    }

    /// <summary>Asks Twitch every few seconds whether the user has confirmed the code, until they have or it ends.</summary>
    private async Task WaitAsync(Waiting waiting, Action connected)
    {
        var stop = waiting.Stop.Token;
        var form = new Dictionary<string, string>
        {
            ["client_id"] = ClientId,
            ["scopes"] = "",
            ["device_code"] = waiting.Device,
            ["grant_type"] = "urn:ietf:params:oauth:grant-type:device_code",
        };
        try
        {
            while (_time.GetUtcNow() < waiting.Ends)
            {
                await Task.Delay(waiting.Interval, stop);
                try
                {
                    var tokens = await _service.PostAsync(Url + "token", form, ReadTokens, stop);
                    await _turn.WaitAsync(stop);
                    try
                    {
                        Keep(tokens);
                    }
                    finally
                    {
                        _turn.Release();
                    }

                    EndWaiting(waiting, null);
                    connected();
                    return;
                }
                catch (ChannelException ex) when (WebService.StatusOf(ex) == HttpStatusCode.BadRequest && !ex.Message.Contains("authorization_pending", StringComparison.Ordinal))
                {
                    EndWaiting(waiting, $"The code was not confirmed. {ex.Message}");
                    return;
                }
                catch (ChannelException)
                {
                    // Not confirmed yet, or no answer this time.
                }
            }

            EndWaiting(waiting, "The code was not confirmed in time. Connect again for a new one.");
        }
        catch (OperationCanceledException)
        {
            // Disconnected, or the server stops.
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "The Twitch account can't be connected");
            EndWaiting(waiting, $"The connection can't be kept: {ex.Message}");
        }
    }

    private string Keep(Tokens tokens)
    {
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            // A minute early: a request takes its time.
            _access = new Access(tokens.Access, now + tokens.Lasts - TimeSpan.FromMinutes(1), now);
            _problem = null;
            _store.Save(tokens.Refresh);
            return tokens.Access;
        }
    }

    private void EndWaiting(Waiting waiting, string? problem)
    {
        lock (_gate)
        {
            if (_waiting == waiting)
            {
                _waiting = null;
                _problem = problem;
            }
        }
    }

    private void StopWaiting()
    {
        lock (_gate)
        {
            _waiting?.Stop.Cancel();
            _waiting = null;
        }
    }

    private Waiting Read(JsonElement answer)
    {
        // The panel makes a link of it.
        var url = new Uri(Text(answer, "verification_uri"));
        if (url.Scheme != Uri.UriSchemeHttps || !(url.Host == "twitch.tv" || url.Host.EndsWith(".twitch.tv", StringComparison.Ordinal)))
        {
            throw new FormatException("The page to confirm the code on is not Twitch's.");
        }

        return new Waiting(
            new TwitchCode(Text(answer, "user_code"), url),
            Text(answer, "device_code"),
            TimeSpan.FromSeconds(Math.Clamp(answer.GetProperty("interval").GetInt32(), 1, 60)),
            _time.GetUtcNow() + TimeSpan.FromSeconds(answer.GetProperty("expires_in").GetInt32()));
    }

    private static Tokens ReadTokens(JsonElement answer) =>
        new(Text(answer, "access_token"), Text(answer, "refresh_token"), TimeSpan.FromSeconds(answer.GetProperty("expires_in").GetInt32()));

    private static string Text(JsonElement answer, string name) =>
        answer.GetProperty(name).GetString() is { Length: > 0 } text ? text : throw new FormatException($"{name} is empty.");
}
