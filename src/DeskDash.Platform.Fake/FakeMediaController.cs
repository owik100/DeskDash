using System.IO.Compression;
using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Two made-up apps with a media session each: "Fake Player" plays two made-up tracks in a loop, with a length and a
/// generated cover; "Edge" has a radio with neither (as many web players give), paused. Time comes from the
/// <see cref="TimeProvider"/>, so a track ends and the next one starts like in a real player. The app the system would
/// call current is the one that last started playing. Each app has its own volume, as in Windows' volume mixer.
/// </summary>
public sealed class FakeMediaController : IMediaController
{
    /// <summary>The ids of the two apps (<see cref="MediaSource.Id"/>).</summary>
    public const string PlayerId = "FakePlayer.exe";
    public const string RadioId = "MSEdge";

    private readonly Lock _gate = new();
    private readonly TimeProvider _time;
    private readonly App[] _apps;
    private App _current;
    private App? _lastRead;
    private bool _stopped;

    public FakeMediaController(TimeProvider time)
    {
        _time = time;
        var now = time.GetUtcNow();
        _apps =
        [
            new(PlayerId, "Fake Player", now, playing: true, volume: 80,
            [
                new("Paper Lanterns", "Northwind Quartet", "Low Tide", TimeSpan.FromSeconds(214), Cover(0x2f6f62, 0xe8b04b)),
                new("Glass Orchard", "Mira Sol", "Glass Orchard", TimeSpan.FromSeconds(187), Cover(0x7a3b5c, 0x6ec1c9)),
            ]),
            new(RadioId, "Edge", now, playing: false, volume: 100, [new("Night Shift Radio, live", "The Static Hours", null, null, null)]),
        ];
        _current = _apps[0];
    }

    public IReadOnlyList<MediaSource> GetSources()
    {
        lock (_gate)
        {
            return _stopped ? [] : _apps.Select(a => new MediaSource(a.Id, a.Name, a.Playing, a == _current)).ToList();
        }
    }

    public MediaSession? GetSession(string sourceId)
    {
        lock (_gate)
        {
            if (Find(sourceId) is not { } app)
            {
                return null;
            }

            _lastRead = app;
            app.Advance(_time.GetUtcNow());
            var track = app.Track;
            var many = app.Tracks.Length > 1;
            return new MediaSession(
                track.Title,
                track.Artist,
                track.Album,
                app.Id,
                app.Name,
                app.Playing,
                CanPlayPause: true,
                CanPrevious: many,
                CanNext: many,
                track.Duration is null ? null : app.Position,
                track.Duration,
                CanSeek: track.Duration is not null);
        }
    }

    public MediaArt? GetArt()
    {
        lock (_gate)
        {
            if (_stopped || _lastRead is null)
            {
                return null;
            }

            _lastRead.Advance(_time.GetUtcNow());
            return _lastRead.Track.Art;
        }
    }

    public void PlayPause(string sourceId)
    {
        lock (_gate)
        {
            var app = Require(sourceId);
            app.Advance(_time.GetUtcNow());
            app.Playing = !app.Playing;
            if (app.Playing)
            {
                _current = app;
            }
        }
    }

    public void Next(string sourceId)
    {
        lock (_gate)
        {
            var app = RequireTracks(sourceId, "a next track");
            app.Go(app.Index + 1, _time.GetUtcNow());
        }
    }

    public void Previous(string sourceId)
    {
        lock (_gate)
        {
            var app = RequireTracks(sourceId, "a previous track");
            app.Advance(_time.GetUtcNow());

            // As most players: back to the start first when the track has played a while.
            app.Go(app.Position > TimeSpan.FromSeconds(3) ? app.Index : app.Index + app.Tracks.Length - 1, _time.GetUtcNow());
        }
    }

    public void Seek(string sourceId, TimeSpan position)
    {
        lock (_gate)
        {
            var app = Require(sourceId);
            app.Advance(_time.GetUtcNow());
            if (app.Track.Duration is not { } length)
            {
                throw new PlatformException($"{app.Name} does not offer moving in the track");
            }

            app.Position = position < TimeSpan.Zero ? TimeSpan.Zero : position > length ? length : position;
        }
    }

    public int? GetAppVolume(string sourceId)
    {
        lock (_gate)
        {
            return Find(sourceId)?.Volume;
        }
    }

    public void SetAppVolume(string sourceId, int level)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(level, 0);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(level, 100);
        lock (_gate)
        {
            Require(sourceId).Volume = level;
        }
    }

    /// <summary>Simulates closing both apps: nothing plays until <see cref="Start"/>.</summary>
    public void Stop()
    {
        lock (_gate)
        {
            _stopped = true;
        }
    }

    /// <summary>Opens the apps again: the player from its first track, playing; the radio paused.</summary>
    public void Start()
    {
        lock (_gate)
        {
            _stopped = false;
            var now = _time.GetUtcNow();
            foreach (var app in _apps)
            {
                app.Go(0, now);
                app.Playing = app.Id == PlayerId;
            }

            _current = _apps[0];
        }
    }

    private App? Find(string sourceId) => _stopped ? null : _apps.FirstOrDefault(a => a.Id == sourceId);

    private App Require(string sourceId) =>
        Find(sourceId) ?? throw new PlatformException(_stopped ? "Nothing is playing" : $"No app plays as {sourceId} now");

    private App RequireTracks(string sourceId, string what)
    {
        var app = Require(sourceId);
        return app.Tracks.Length > 1 ? app : throw new PlatformException($"{app.Name} does not offer {what}");
    }

    /// <summary>One app: its tracks in a loop, where it is in them, whether it plays, and its volume.</summary>
    private sealed class App(string id, string name, DateTimeOffset now, bool playing, int volume, Track[] tracks)
    {
        private DateTimeOffset _since = now;

        public string Id { get; } = id;

        public string Name { get; } = name;

        public Track[] Tracks { get; } = tracks;

        public bool Playing { get; set; } = playing;

        public int Volume { get; set; } = volume;

        public int Index { get; private set; }

        public TimeSpan Position { get; set; }

        public Track Track => Tracks[Index];

        public void Go(int index, DateTimeOffset at)
        {
            Index = index % Tracks.Length;
            Position = TimeSpan.Zero;
            _since = at;
        }

        /// <summary>Moves the position on by the time since the last look, into the next tracks when this one ended.</summary>
        public void Advance(DateTimeOffset at)
        {
            if (Playing)
            {
                Position += at - _since;
                while (Track.Duration is { } length && Position >= length)
                {
                    Position -= length;
                    Index = (Index + 1) % Tracks.Length;
                }
            }

            _since = at;
        }
    }

    private sealed record Track(string Title, string? Artist, string? Album, TimeSpan? Duration, MediaArt? Art);

    /// <summary>
    /// A 96 × 96 PNG: a diagonal blend of two colors with a lighter disc, so each made-up track has its own; with its
    /// color, as a real controller reads it.
    /// </summary>
    private static MediaArt Cover(int from, int to)
    {
        const int size = 96;
        var pixels = new byte[size * (1 + size * 3)];
        var rgb = new byte[size * size * 3];
        var i = 0;
        var j = 0;
        for (var y = 0; y < size; y++)
        {
            pixels[i++] = 0; // filter: none
            for (var x = 0; x < size; x++)
            {
                var t = (x + y) / (2.0 * (size - 1));
                var dx = x - size * 0.62;
                var dy = y - size * 0.38;
                var disc = dx * dx + dy * dy < size * size * 0.06 ? 0.25 : 0;
                for (var shift = 16; shift >= 0; shift -= 8)
                {
                    var a = (from >> shift) & 0xff;
                    var b = (to >> shift) & 0xff;
                    var c = a + (b - a) * t;
                    pixels[i++] = rgb[j++] = (byte)Math.Round(c + (255 - c) * disc);
                }
            }
        }

        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        var header = new byte[13];
        WriteBigEndian(header, 0, size);
        WriteBigEndian(header, 4, size);
        header[8] = 8; // bits per channel
        header[9] = 2; // RGB
        Chunk(png, "IHDR", header);
        using (var compressed = new MemoryStream())
        {
            using (var zlib = new ZLibStream(compressed, CompressionLevel.Optimal, leaveOpen: true))
            {
                zlib.Write(pixels);
            }

            Chunk(png, "IDAT", compressed.ToArray());
        }

        Chunk(png, "IEND", []);
        return new MediaArt(png.ToArray(), "image/png", CoverColor.Dominant(rgb, 3));
    }

    private static void Chunk(Stream png, string type, byte[] data)
    {
        var length = new byte[4];
        WriteBigEndian(length, 0, data.Length);
        png.Write(length);
        var typed = Encoding.ASCII.GetBytes(type).Concat(data).ToArray();
        png.Write(typed);
        var crc = new byte[4];
        WriteBigEndian(crc, 0, (int)Crc32(typed));
        png.Write(crc);
    }

    private static void WriteBigEndian(byte[] buffer, int offset, int value)
    {
        buffer[offset] = (byte)(value >> 24);
        buffer[offset + 1] = (byte)(value >> 16);
        buffer[offset + 2] = (byte)(value >> 8);
        buffer[offset + 3] = (byte)value;
    }

    private static uint Crc32(byte[] data)
    {
        var crc = 0xffffffffu;
        foreach (var b in data)
        {
            crc ^= b;
            for (var k = 0; k < 8; k++)
            {
                crc = (crc & 1) != 0 ? 0xedb88320u ^ (crc >> 1) : crc >> 1;
            }
        }

        return ~crc;
    }
}
