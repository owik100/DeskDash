using DeskDash.Core.Platform;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Channels;

/// <summary>
/// What keeps DeskDash connected to the user's Twitch account, in twitch.json: a refresh token. Twitch takes each one once
/// and gives the next, so it changes every few hours while a Twitch channel is watched.
/// </summary>
public sealed class TwitchTokenStore(string path, ISecretProtector protector, ILogger<TwitchTokenStore> logger)
    : SecretFile(path, "Twitch connection", protector, logger);
