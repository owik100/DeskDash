namespace DeskDash.Platform.Windows.Media;

/// <summary>A name for people from the app id Windows gives a media session.</summary>
public static class MediaSourceNames
{
    private static readonly Dictionary<string, string> Known = new(StringComparer.OrdinalIgnoreCase)
    {
        ["msedge"] = "Edge",
        ["chrome"] = "Chrome",
        ["firefox"] = "Firefox",

        // Firefox registers its media sessions under this id, a hash of its install folder's default.
        ["308046B0AF4A39CB"] = "Firefox",
        ["brave"] = "Brave",
        ["opera"] = "Opera",
        ["vivaldi"] = "Vivaldi",
        ["spotify"] = "Spotify",
        ["vlc"] = "VLC",
        ["foobar2000"] = "foobar2000",
        ["aimp"] = "AIMP",
        ["itunes"] = "iTunes",
        ["discord"] = "Discord",
    };

    /// <summary>
    /// "Spotify.exe" → "Spotify", "MSEdge" → "Edge", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic" → "ZuneMusic"
    /// (Store apps are better named by <c>AppInfo</c> first; this is what is left when that fails), else the id
    /// without ".exe" and folders, its first letter upper case.
    /// </summary>
    public static string FromAppId(string appId)
    {
        var name = appId.Trim();
        if (name.Length == 0)
        {
            return "Unknown app";
        }

        // A Store app: "<package family>!<app>".
        var bang = name.LastIndexOf('!');
        if (bang >= 0 && bang < name.Length - 1)
        {
            name = name[(bang + 1)..];
        }

        name = name[(name.LastIndexOfAny(['\\', '/']) + 1)..];
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            name = name[..^4];
        }

        // "Microsoft.ZuneMusic": the last part.
        var dot = name.LastIndexOf('.');
        if (dot >= 0 && dot < name.Length - 1)
        {
            name = name[(dot + 1)..];
        }

        if (Known.TryGetValue(name, out var known))
        {
            return known;
        }

        return name.Length == 0 ? appId : char.ToUpperInvariant(name[0]) + name[1..];
    }
}

/// <summary>Where a track is, from the timeline an app last reported.</summary>
public static class MediaTimeline
{
    /// <summary>
    /// Position and length from the session's timeline; both null when it has none (an end not after the start, as
    /// web players and radios often give). Apps report the position only now and then, with the time they did: while
    /// playing, the time since is added. Kept within the track.
    /// </summary>
    public static (TimeSpan? Position, TimeSpan? Duration) Read(
        TimeSpan start,
        TimeSpan end,
        TimeSpan position,
        DateTimeOffset lastUpdated,
        DateTimeOffset now,
        bool playing)
    {
        var duration = end - start;
        if (duration <= TimeSpan.Zero)
        {
            return (null, null);
        }

        var at = position - start;

        // Some apps leave the update time at its default (year 1601): no way to tell how far it moved since.
        if (playing && lastUpdated.Year > 2000 && now > lastUpdated)
        {
            at += now - lastUpdated;
        }

        return (at < TimeSpan.Zero ? TimeSpan.Zero : at > duration ? duration : at, duration);
    }
}

/// <summary>The kind of a cover image from its first bytes: apps do not always give a content type.</summary>
public static class ImageKind
{
    /// <summary>"image/png", "image/jpeg", "image/gif", "image/webp" or "image/bmp"; null for anything else.</summary>
    public static string? Of(ReadOnlySpan<byte> bytes) =>
        bytes.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4e, 0x47]) ? "image/png"
        : bytes.StartsWith((ReadOnlySpan<byte>)[0xff, 0xd8, 0xff]) ? "image/jpeg"
        : bytes.StartsWith("GIF8"u8) ? "image/gif"
        : bytes.Length >= 12 && bytes.StartsWith("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8) ? "image/webp"
        : bytes.StartsWith("BM"u8) ? "image/bmp"
        : null;
}
