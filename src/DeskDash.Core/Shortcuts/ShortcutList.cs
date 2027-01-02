using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Shortcuts;

/// <param name="Id">Made up when it was added; a widget keeps only this.</param>
/// <param name="Keys">What is pressed (<see cref="KeyChord"/>): "Ctrl+Shift+M".</param>
/// <param name="Icon">The name of a picture the devices have (mobile/lib/shortcuts/icons.ts); null: the key itself is shown.</param>
public sealed record SavedShortcut(
    string Id,
    string Name,
    string Keys,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon = null) : ISavedItem;

/// <summary>
/// The keyboard shortcuts a device may press on this computer, kept in shortcuts.json: { "shortcuts": [ { "id", "name",
/// "keys", "icon"? } ] }. The user adds them in the panel, on this computer; a device sends only an id, so it can press
/// nothing else.
/// </summary>
public sealed class ShortcutList(string path, ILogger<ShortcutList> logger) : SavedList<SavedShortcut>(path, "shortcuts", Max, logger)
{
    public const int Max = 100;

    public const int MaxNameLength = 64;

    /// <summary>Adds the shortcut; the same keys under the same name already there are returned as they are. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="InvalidDataException">shortcuts.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">shortcuts.json can't be written.</exception>
    public SavedShortcut? Add(string name, KeyChord keys, string? icon = null)
    {
        var (clean, text) = (CleanName(name, MaxNameLength, keys.ToString()), keys.ToString());
        return All().FirstOrDefault(s => s.Name == clean && s.Keys == text)
            ?? Add(new SavedShortcut(Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(6)), clean, text, icon));
    }

    /// <summary>Changes it in every widget that has it. Null when there is no such shortcut.</summary>
    /// <exception cref="InvalidDataException">shortcuts.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">shortcuts.json can't be written.</exception>
    public SavedShortcut? Change(string id, string name, KeyChord keys, string? icon) =>
        Change(id, shortcut => shortcut with { Name = CleanName(name, MaxNameLength, keys.ToString()), Keys = keys.ToString(), Icon = icon });

    /// <summary>Whether it may be the name of a picture. Which ones there are only the devices know: a newer one may have more.</summary>
    public static bool IsIconName(string icon) => icon.Length is > 0 and <= 32 && icon.All(c => char.IsAsciiLetterLower(c) || c == '-');

    protected override IEnumerable<SavedShortcut> Read(string text)
    {
        var shortcuts = JsonSerializer.Deserialize<ShortcutsFile>(text, JsonOptions)?.Shortcuts ?? [];
        return shortcuts.Any(s => s is null || string.IsNullOrEmpty(s.Id) || string.IsNullOrEmpty(s.Name) || KeyChord.Parse(s.Keys) is null)
            ? throw new JsonException("Every shortcut needs an id, a name and keys like Ctrl+Shift+M.")
            : shortcuts;
    }

    protected override void Write(Stream stream, IReadOnlyList<SavedShortcut> items) => JsonSerializer.Serialize(stream, new ShortcutsFile(items), JsonOptions);

    private sealed record ShortcutsFile(IReadOnlyList<SavedShortcut>? Shortcuts);
}
