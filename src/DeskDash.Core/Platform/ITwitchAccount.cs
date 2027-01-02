namespace DeskDash.Core.Platform;

/// <summary>
/// The user's Twitch account, which Twitch wants before it says how many follow a channel. The user confirms a code on
/// twitch.tv, so DeskDash sees no password; it asks for no permission, so it can only read what is public.
/// </summary>
public interface ITwitchAccount
{
    TwitchState State { get; }

    /// <summary>
    /// Gets a code for the user to confirm and waits for that in the background; while one waits, its code is given
    /// again. Throws <see cref="ChannelException"/> when Twitch gives none.
    /// </summary>
    /// <param name="connected">Called when the user has confirmed it.</param>
    Task<TwitchState> ConnectAsync(Action connected, CancellationToken cancellationToken);

    /// <summary>Forgets the account, or the code that waits.</summary>
    Task DisconnectAsync(CancellationToken cancellationToken);
}

/// <param name="Code">Waiting for the user to confirm it; null: nothing waits.</param>
/// <param name="Problem">Why the last try, or the connection there was, ended.</param>
public sealed record TwitchState(bool Connected, TwitchCode? Code = null, string? Problem = null);

/// <param name="Url">The page of Twitch to confirm the code on.</param>
public sealed record TwitchCode(string Code, Uri Url);
