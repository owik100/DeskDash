namespace DeskDash.Core.Platform;

/// <summary>
/// The color a cover is known by, for a widget that takes its color from the cover: the one that covers most of it,
/// with colorful parts counting more than grey ones, and near black and near white counting little (a dark cover
/// with a red title is red, one that is all dark stays dark). The platform gives the pixels of the cover made small.
/// </summary>
public static class CoverColor
{
    /// <summary>Pixels less opaque than this are left out.</summary>
    private const int MinAlpha = 128;

    /// <summary>
    /// The color as "#rrggbb" (lower case), or null when no pixel is opaque.
    /// </summary>
    /// <param name="pixels">Rows of pixels, one byte per channel: red, green, blue and, with 4 channels, alpha.</param>
    /// <param name="channels">3 (RGB) or 4 (RGBA).</param>
    public static string? Dominant(ReadOnlySpan<byte> pixels, int channels)
    {
        if (channels is not (3 or 4))
        {
            throw new ArgumentOutOfRangeException(nameof(channels), channels, "3 or 4");
        }

        // Pixels are counted in boxes of 32 levels a channel; a box's color is the mean of its pixels.
        var counts = new int[512];
        var sums = new long[512 * 3];
        for (var i = 0; i + channels <= pixels.Length; i += channels)
        {
            if (channels == 4 && pixels[i + 3] < MinAlpha)
            {
                continue;
            }

            int r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
            var box = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5;
            counts[box]++;
            sums[box * 3] += r;
            sums[box * 3 + 1] += g;
            sums[box * 3 + 2] += b;
        }

        var best = -1;
        var bestScore = 0.0;
        for (var box = 0; box < counts.Length; box++)
        {
            if (counts[box] == 0)
            {
                continue;
            }

            var (r, g, b) = Mean(box);
            var score = counts[box] * Weight(r, g, b);
            if (score > bestScore)
            {
                best = box;
                bestScore = score;
            }
        }

        if (best < 0)
        {
            return null;
        }

        var (red, green, blue) = Mean(best);
        return $"#{red:x2}{green:x2}{blue:x2}";

        (int R, int G, int B) Mean(int box)
        {
            var count = counts[box];
            return ((int)((sums[box * 3] + count / 2) / count), (int)((sums[box * 3 + 1] + count / 2) / count), (int)((sums[box * 3 + 2] + count / 2) / count));
        }
    }

    /// <summary>How much a pixel of this color counts: grey 0.3, a full color 1; near black or near white a quarter of that.</summary>
    private static double Weight(int r, int g, int b)
    {
        var max = Math.Max(r, Math.Max(g, b));
        var min = Math.Min(r, Math.Min(g, b));
        var saturation = max == 0 ? 0 : (max - min) / (double)max;
        var weight = 0.3 + 0.7 * saturation;
        return max < 40 || min > 225 ? weight * 0.25 : weight;
    }
}
