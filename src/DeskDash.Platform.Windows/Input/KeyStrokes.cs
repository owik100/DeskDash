using DeskDash.Core.Shortcuts;

namespace DeskDash.Platform.Windows.Input;

/// <param name="VirtualKey">Windows' code of the key (VK_...).</param>
/// <param name="Extended">One of the keys with a second code on the keyboard: the arrows beside the number pad, Win, ...</param>
internal readonly record struct KeyStroke(ushort VirtualKey, bool Extended = false);

/// <summary>Which keys of Windows a shortcut is.</summary>
internal static class KeyStrokes
{
    /// <summary>The keys in the order they go down: the modifiers, then the key. They come up the other way round.</summary>
    /// <param name="keyAt">The virtual key at a place of the keyboard (its scan code) in the layout in use: what a comma or a bracket is differs.</param>
    public static IReadOnlyList<KeyStroke> Of(KeyChord chord, Func<ushort, ushort> keyAt)
    {
        var strokes = new List<KeyStroke>(5);
        if (chord.Modifiers.HasFlag(KeyModifiers.Ctrl))
        {
            strokes.Add(new(0x11));
        }

        if (chord.Modifiers.HasFlag(KeyModifiers.Shift))
        {
            strokes.Add(new(0x10));
        }

        if (chord.Modifiers.HasFlag(KeyModifiers.Alt))
        {
            strokes.Add(new(0x12));
        }

        if (chord.Modifiers.HasFlag(KeyModifiers.Win))
        {
            strokes.Add(new(0x5B, Extended: true));
        }

        strokes.Add(KeyOf(chord.Key, keyAt));
        return strokes;
    }

    private static KeyStroke KeyOf(string key, Func<ushort, ushort> keyAt) => key switch
    {
        // A letter or a digit: its own character.
        { Length: 1 } => new(key[0]),
        "Enter" => new(0x0D),
        "Esc" => new(0x1B),
        "Tab" => new(0x09),
        "Space" => new(0x20),
        "Backspace" => new(0x08),
        "Pause" => new(0x13),
        "PageUp" => new(0x21, true),
        "PageDown" => new(0x22, true),
        "End" => new(0x23, true),
        "Home" => new(0x24, true),
        "Left" => new(0x25, true),
        "Up" => new(0x26, true),
        "Right" => new(0x27, true),
        "Down" => new(0x28, true),
        "PrintScreen" => new(0x2C, true),
        "Insert" => new(0x2D, true),
        "Delete" => new(0x2E, true),
        "NumMultiply" => new(0x6A),
        "NumAdd" => new(0x6B),
        "NumSubtract" => new(0x6D),
        "NumDecimal" => new(0x6E),
        "NumDivide" => new(0x6F, true),
        "Minus" => new(keyAt(0x0C)),
        "Equal" => new(keyAt(0x0D)),
        "BracketLeft" => new(keyAt(0x1A)),
        "BracketRight" => new(keyAt(0x1B)),
        "Semicolon" => new(keyAt(0x27)),
        "Quote" => new(keyAt(0x28)),
        "Backquote" => new(keyAt(0x29)),
        "Backslash" => new(keyAt(0x2B)),
        "Comma" => new(keyAt(0x33)),
        "Period" => new(keyAt(0x34)),
        "Slash" => new(keyAt(0x35)),
        _ when key.StartsWith("Num", StringComparison.Ordinal) => new((ushort)(0x60 + (key[3] - '0'))),
        _ when key[0] == 'F' => new((ushort)(0x70 + int.Parse(key.AsSpan(1), System.Globalization.CultureInfo.InvariantCulture) - 1)),
        _ => throw new ArgumentOutOfRangeException(nameof(key), key, "Not a key of KeyChord."),
    };
}
