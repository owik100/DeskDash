using System.Text.RegularExpressions;

namespace DeskDash.Core.Data;

/// <summary>
/// Data key grammar: lowercase segments separated by dots ("gpu.0.temp", "ai.claude-code.cost").
/// A pattern is a key, "prefix.*" (any number of further segments) or "*" (everything).
/// </summary>
public static partial class DataKeys
{
    [GeneratedRegex(@"^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$")]
    private static partial Regex KeyRegex();

    public static bool IsValidKey(string? key) => key is not null && KeyRegex().IsMatch(key);

    public static bool IsValidPattern(string? pattern) =>
        pattern is not null && (pattern == "*" || IsValidKey(pattern) ||
                                (pattern.EndsWith(".*", StringComparison.Ordinal) && IsValidKey(pattern[..^2])));

    public static bool Matches(string pattern, string key)
    {
        if (pattern == "*")
        {
            return true;
        }

        if (pattern.EndsWith(".*", StringComparison.Ordinal))
        {
            var prefix = pattern[..^1]; // keep the dot: "audio." matches "audio.volume", not "audiox.volume"
            return key.StartsWith(prefix, StringComparison.Ordinal);
        }

        return key == pattern;
    }

    /// <summary>True when one key is a prefix of the other ("audio.device" and "audio.device.name").</summary>
    public static bool Overlap(string a, string b) =>
        a.StartsWith(b + ".", StringComparison.Ordinal) || b.StartsWith(a + ".", StringComparison.Ordinal);
}
