using DeskDash.Core.Platform;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Channels;

/// <summary>
/// The user's own key of the YouTube Data API, kept in youtube.json. YouTube gives no numbers without one, and its rules
/// forbid a key in an open source program, so each user has their own. It goes only to YouTube, not even back to the panel.
/// </summary>
public sealed class YouTubeKeyStore(string path, ISecretProtector protector, ILogger<YouTubeKeyStore> logger)
    : SecretFile(path, "YouTube key", protector, logger)
{
    /// <summary>Whether this can be a key at all: it goes in a header of the request.</summary>
    public static bool IsKey(string text) => text.Length is > 0 and <= 200 && text.All(c => c is > ' ' and <= '~');
}
