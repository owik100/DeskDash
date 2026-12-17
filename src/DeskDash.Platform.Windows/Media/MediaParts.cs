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

/// <summary>The ids of media sessions (<see cref="Core.Platform.MediaSource.Id"/>) from their apps' ids.</summary>
public static class MediaSourceIds
{
    /// <summary>
    /// One id for each session, in order: the app's id ("Spotify.exe"); the second session of the same app gets
    /// "#2" after it ("Chrome#2"), the third "#3", and so on.
    /// </summary>
    public static IReadOnlyList<string> Of(IReadOnlyList<string> appIds)
    {
        var seen = new Dictionary<string, int>(StringComparer.Ordinal);
        var ids = new List<string>(appIds.Count);
        foreach (var app in appIds)
        {
            var count = seen.GetValueOrDefault(app) + 1;
            seen[app] = count;
            ids.Add(count == 1 ? app : $"{app}#{count}");
        }

        return ids;
    }

    /// <summary>The app's id of a session's id: "Chrome#2" → "Chrome".</summary>
    public static string AppOf(string sourceId)
    {
        var hash = sourceId.LastIndexOf('#');
        return hash > 0 && hash < sourceId.Length - 1 && sourceId[(hash + 1)..].All(char.IsAsciiDigit) ? sourceId[..hash] : sourceId;
    }
}

/// <summary>Whether a sound of Windows' volume mixer (an audio session) is of the app of a media session.</summary>
public static class AppAudio
{
    /// <summary>Media session app ids that are not the name of the program: Firefox registers under a hash.</summary>
    private static readonly Dictionary<string, string> Programs = new(StringComparer.OrdinalIgnoreCase)
    {
        ["308046B0AF4A39CB"] = "firefox",
    };

    /// <summary>
    /// A desktop app ("Spotify.exe", "MSEdge", "Chrome"): the program's name is the id without ".exe" and folders. A
    /// Store app ("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"): the program is named as the part after "!", or
    /// the audio session's instance id names the package (its name and publisher).
    /// </summary>
    /// <param name="appId">The media session's app id.</param>
    /// <param name="processName">The name of the program that plays the sound, without ".exe".</param>
    /// <param name="instanceId">The audio session's instance id (it holds the program's path).</param>
    public static bool Matches(string appId, string processName, string instanceId)
    {
        var bang = appId.IndexOf('!');
        if (bang > 0)
        {
            var family = appId[..bang];
            var underscore = family.LastIndexOf('_');
            var packaged = underscore > 0
                && instanceId.Contains(family[..underscore], StringComparison.OrdinalIgnoreCase)
                && instanceId.Contains(family[(underscore + 1)..], StringComparison.OrdinalIgnoreCase);
            return packaged || string.Equals(processName, appId[(bang + 1)..], StringComparison.OrdinalIgnoreCase);
        }

        var name = appId[(appId.LastIndexOfAny(['\\', '/']) + 1)..];
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            name = name[..^4];
        }

        return name.Length > 0 && string.Equals(processName, Programs.GetValueOrDefault(name, name), StringComparison.OrdinalIgnoreCase);
    }
}
