using System.Security.Cryptography;
using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;

namespace DeskDash.Core.Providers;

/// <summary>
/// The last few covers by id, for GET /api/media/art/{id}: <c>media.now</c> carries only the id, so a cover goes
/// to each phone once, over HTTP, and is cached there. A few are kept so a phone that is a track behind still gets
/// its cover. Read from request threads while the provider adds.
/// <para>
/// The id is the only key to a cover: the endpoint takes no token, because the admin panel's preview shows covers with
/// a plain image tag, which cannot send one. So the id is a keyed hash (HMAC with a secret made at start, never
/// stored): only clients given <c>media.now</c> learn it, and someone with the same cover file cannot work it out to
/// check what plays here.
/// </para>
/// </summary>
public sealed class MediaArtCache
{
    /// <summary>How many covers are kept.</summary>
    public const int Capacity = 3;

    private readonly Lock _gate = new();
    private readonly List<(string Hash, MediaArt Art)> _items = [];
    private readonly byte[] _secret = RandomNumberGenerator.GetBytes(32);

    /// <summary>Whether text has the form of an id: 32 lowercase hex digits.</summary>
    public static bool IsId(string text) => text.Length == 32 && text.All(char.IsAsciiHexDigitLower);

    /// <summary>Keeps the cover and returns its id (see <see cref="IsId"/>), dropping the oldest when full.</summary>
    public string Add(MediaArt art)
    {
        var hash = Convert.ToHexStringLower(HMACSHA256.HashData(_secret, art.Bytes))[..32];
        lock (_gate)
        {
            _items.RemoveAll(i => i.Hash == hash);
            _items.Add((hash, art));
            if (_items.Count > Capacity)
            {
                _items.RemoveAt(0);
            }
        }

        return hash;
    }

    /// <summary>The cover with this hash, or null when it is not (or no longer) kept.</summary>
    public MediaArt? Get(string hash)
    {
        lock (_gate)
        {
            return _items.Find(i => i.Hash == hash).Art;
        }
    }
}

/// <summary>
/// media.now from <see cref="IMediaController"/>, polled every 500 ms like audio, but only while someone watches it
/// (<see cref="DataCost.OnDemand"/>): with no media widget on a screen nothing is read. The cover is hashed only when the
/// controller gives a new one; position and length go in whole seconds, so while a timed track plays the value changes
/// once a second.
/// </summary>
public sealed class MediaProvider : IDataProvider
{
    private readonly IMediaController _media;
    private readonly MediaArtCache _arts;
    private MediaArt? _lastArt;
    private string? _lastHash;
    private string? _lastColor;

    public MediaProvider(IMediaController media, MediaArtCache arts)
    {
        _media = media;
        _arts = arts;
    }

    public string Name => "media";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            "media.now",
            DataValueType.Object,
            "What plays now: { title, artist, album, source: { id, name }, playing, canPlayPause, canPrev, canNext, canSeek, art, color, position, duration }; "
                + "art is the cover's id for /api/media/art/{id}, color its main color as #rrggbb (null without a cover), "
                + "position and duration are seconds (null when the app reports no time), "
                + "canSeek: media.seek works; null when nothing plays",
            // What the user listens to is read only while a widget shows it, not all the time.
            Cost: DataCost.OnDemand,
            Feature: PlatformFeature.Media),
    ];

    public TimeSpan Interval => TimeSpan.FromMilliseconds(500);

    public void Collect(IDataStore store)
    {
        var session = _media.GetCurrentSession();
        var art = session is null ? null : _media.GetArt();
        if (!ReferenceEquals(art, _lastArt))
        {
            _lastArt = art;
            _lastHash = art is null ? null : _arts.Add(art);
            _lastColor = art?.Color;
        }

        store.Publish(new Dictionary<string, JsonNode?>
        {
            ["media.now"] = session is null ? null : Now(session, _lastHash, _lastColor),
        });
    }

    private static JsonObject Now(MediaSession session, string? art, string? color)
    {
        var duration = session.Duration is { } d && d > TimeSpan.Zero ? (int?)Math.Round(d.TotalSeconds) : null;
        var position = duration is { } length && session.Position is { } p
            ? (int?)Math.Clamp((int)Math.Floor(p.TotalSeconds), 0, length)
            : null;

        return new JsonObject
        {
            ["title"] = session.Title,
            ["artist"] = session.Artist,
            ["album"] = session.Album,
            ["source"] = new JsonObject { ["id"] = session.SourceId, ["name"] = session.SourceName },
            ["playing"] = session.IsPlaying,
            ["canPlayPause"] = session.CanPlayPause,
            ["canPrev"] = session.CanPrevious,
            ["canNext"] = session.CanNext,
            // Only with a timeline: a place to go to needs a length.
            ["canSeek"] = session.CanSeek && duration is not null,
            ["art"] = art,
            ["color"] = color,
            ["position"] = position,
            ["duration"] = duration,
        };
    }
}
