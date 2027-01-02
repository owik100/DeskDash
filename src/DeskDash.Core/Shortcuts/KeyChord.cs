using System.Collections.Frozen;

namespace DeskDash.Core.Shortcuts;

[Flags]
public enum KeyModifiers
{
    None = 0,
    Ctrl = 1,
    Shift = 2,
    Alt = 4,
    Win = 8,
}

/// <summary>
/// Keys pressed together: modifiers and one key, written "Ctrl+Shift+M". The names of the keys are the same in the panel
/// (mobile/lib/shortcuts/keys.ts).
/// </summary>
public sealed record KeyChord
{
    /// <summary>Every key but the modifiers. The punctuation is named by its place on a US keyboard.</summary>
    public static readonly FrozenSet<string> Keys = new[]
    {
        "Enter", "Esc", "Tab", "Space", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown",
        "Up", "Down", "Left", "Right", "PrintScreen", "Pause",
        "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Backquote", "Comma", "Period", "Slash",
        "NumAdd", "NumSubtract", "NumMultiply", "NumDivide", "NumDecimal",
    }
        .Concat(Enumerable.Range('A', 26).Select(c => ((char)c).ToString()))
        .Concat(Enumerable.Range(0, 10).Select(n => $"{n}"))
        .Concat(Enumerable.Range(0, 10).Select(n => $"Num{n}"))
        .Concat(Enumerable.Range(1, 24).Select(n => $"F{n}"))
        .ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    private KeyChord(KeyModifiers modifiers, string key)
    {
        Modifiers = modifiers;
        Key = key;
    }

    public KeyModifiers Modifiers { get; }

    /// <summary>One of <see cref="Keys"/>, written as there.</summary>
    public string Key { get; }

    /// <summary>"ctrl + shift + m" too. Null when it is not modifiers, each once, and then one key.</summary>
    public static KeyChord? Parse(string? text)
    {
        var parts = text?.Split('+', StringSplitOptions.TrimEntries) ?? [];
        if (parts.Length == 0 || !Keys.TryGetValue(parts[^1], out var key))
        {
            return null;
        }

        var modifiers = KeyModifiers.None;
        foreach (var part in parts[..^1])
        {
            KeyModifiers? modifier = part.ToUpperInvariant() switch
            {
                "CTRL" => KeyModifiers.Ctrl,
                "SHIFT" => KeyModifiers.Shift,
                "ALT" => KeyModifiers.Alt,
                "WIN" => KeyModifiers.Win,
                _ => null,
            };
            if (modifier is not { } one || modifiers.HasFlag(one))
            {
                return null;
            }

            modifiers |= one;
        }

        return new KeyChord(modifiers, key);
    }

    /// <summary>Why no program can press it, as Windows takes it only from the keyboard itself; null when one can.</summary>
    public string? Reserved => (Modifiers, Key) switch
    {
        (KeyModifiers.Ctrl | KeyModifiers.Alt, "Delete") => "Windows takes Ctrl+Alt+Delete only from the keyboard itself.",
        (KeyModifiers.Win, "L") => "Windows takes Win+L only from the keyboard itself.",
        _ => null,
    };

    /// <summary>"Ctrl+Shift+M": always in the same order, so equal ones are written alike.</summary>
    public override string ToString() => string.Join('+', new[] { KeyModifiers.Ctrl, KeyModifiers.Shift, KeyModifiers.Alt, KeyModifiers.Win }
        .Where(m => Modifiers.HasFlag(m)).Select(m => m.ToString()).Append(Key));
}
