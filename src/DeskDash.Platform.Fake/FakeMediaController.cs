using System.IO.Compression;
using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// A made-up player of three made-up tracks in a loop: two from "Fake Player" with a length and a generated cover,
/// one from a browser with neither (as many web players give). Time comes from the <see cref="TimeProvider"/>, so a
/// track ends and the next one starts like in a real player.
/// </summary>
public sealed class FakeMediaController : IMediaController
{
    private static readonly Track[] Tracks =
    [
        new("Paper Lanterns", "Northwind Quartet", "Low Tide", "FakePlayer.exe", "Fake Player", TimeSpan.FromSeconds(214), Cover(0x2f6f62, 0xe8b04b)),
        new("Glass Orchard", "Mira Sol", "Glass Orchard", "FakePlayer.exe", "Fake Player", TimeSpan.FromSeconds(187), Cover(0x7a3b5c, 0x6ec1c9)),
        new("Night Shift Radio, live", "The Static Hours", null, "MSEdge", "Edge", null, null),
    ];

    private readonly Lock _gate = new();
    private readonly TimeProvider _time;
    private int _index;
    private bool _playing = true;
    private bool _stopped;
    private TimeSpan _position;
    private DateTimeOffset _since;

    public FakeMediaController(TimeProvider time)
    {
        _time = time;
        _since = time.GetUtcNow();
    }

    public MediaSession? GetCurrentSession()
    {
        lock (_gate)
        {
            if (_stopped)
            {
                return null;
            }

            Advance();
            var track = Tracks[_index];
            return new MediaSession(
                track.Title,
                track.Artist,
                track.Album,
                track.SourceId,
                track.SourceName,
                _playing,
                CanPlayPause: true,
                CanPrevious: true,
                CanNext: true,
                track.Duration is null ? null : _position,
                track.Duration,
                CanSeek: track.Duration is not null);
        }
    }

    public MediaArt? GetArt()
    {
        lock (_gate)
        {
            Advance();
            return _stopped ? null : Tracks[_index].Art;
        }
    }

    public void PlayPause()
    {
        lock (_gate)
        {
            RequirePlaying();
            Advance();
            _playing = !_playing;
        }
    }

    public void Next()
    {
        lock (_gate)
        {
            RequirePlaying();
            Go(_index + 1);
        }
    }

    public void Previous()
    {
        lock (_gate)
        {
            RequirePlaying();
            Advance();

            // As most players: back to the start first when the track has played a while.
            Go(_position > TimeSpan.FromSeconds(3) ? _index : _index + Tracks.Length - 1);
        }
    }

    public void Seek(TimeSpan position)
    {
        lock (_gate)
        {
            RequirePlaying();
            Advance();
            if (Tracks[_index].Duration is not { } length)
            {
                throw new PlatformException($"{Tracks[_index].SourceName} does not offer moving in the track");
            }

            _position = position < TimeSpan.Zero ? TimeSpan.Zero : position > length ? length : position;
        }
    }

    /// <summary>Simulates closing the player: nothing plays until <see cref="Start"/>.</summary>
    public void Stop()
    {
        lock (_gate)
        {
            _stopped = true;
        }
    }

    /// <summary>Starts playing the first track from its start.</summary>
    public void Start()
    {
        lock (_gate)
        {
            _stopped = false;
            _playing = true;
            Go(0);
        }
    }

    private void RequirePlaying()
    {
        if (_stopped)
        {
            throw new PlatformException("Nothing is playing");
        }
    }

    private void Go(int index)
    {
        _index = index % Tracks.Length;
        _position = TimeSpan.Zero;
        _since = _time.GetUtcNow();
    }

    /// <summary>Moves the position on by the time since the last look, into the next tracks when this one ended.</summary>
    private void Advance()
    {
        var now = _time.GetUtcNow();
        if (_playing && !_stopped)
        {
            _position += now - _since;
            while (Tracks[_index].Duration is { } length && _position >= length)
            {
                _position -= length;
                _index = (_index + 1) % Tracks.Length;
            }
        }

        _since = now;
    }

    private sealed record Track(
        string Title,
        string? Artist,
        string? Album,
        string SourceId,
        string SourceName,
        TimeSpan? Duration,
        MediaArt? Art);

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
