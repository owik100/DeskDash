using System.Text.Json;
using DeskDash.Core.Runtime;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Settings;

public interface ISavedItem
{
    string Id { get; }
}

/// <summary>
/// A short list the user adds to and removes from in the panel (news feeds, calendars, apps, shortcuts), in a JSON file of its own. Read
/// once, at first use; every change is written at once. A file that can't be read is never overwritten: changes throw
/// until it is fixed and the server restarted.
/// </summary>
/// <param name="what">What it lists, for messages: "feeds".</param>
public abstract class SavedList<T>(string path, string what, int max, ILogger logger)
    where T : class, ISavedItem
{
    protected static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly Lock _gate = new();
    private List<T>? _items;
    private string? _fileError;

    public string Path { get; } = System.IO.Path.GetFullPath(path);

    /// <summary>The first added first.</summary>
    public IReadOnlyList<T> All()
    {
        lock (_gate)
        {
            return [.. Load()];
        }
    }

    public T? Find(string id)
    {
        lock (_gate)
        {
            return Load().Find(i => i.Id == id);
        }
    }

    /// <summary>False when there is no such item.</summary>
    /// <exception cref="InvalidDataException">The file can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">The file can't be written.</exception>
    public bool Remove(string id)
    {
        lock (_gate)
        {
            var items = Writable();
            var left = items.Where(i => i.Id != id).ToList();
            if (left.Count == items.Count)
            {
                return false;
            }

            Save(left);
            return true;
        }
    }

    /// <summary>Adds the item; one with this id already there is returned as it is, unless it is to be replaced. Null when the list is full.</summary>
    protected T? Add(T item, Func<T, bool>? replace = null)
    {
        lock (_gate)
        {
            var items = Writable();
            var at = items.FindIndex(i => i.Id == item.Id);
            if (at >= 0 && replace?.Invoke(items[at]) != true)
            {
                return items[at];
            }

            if (at < 0 && items.Count >= max)
            {
                return null;
            }

            Save(at < 0 ? [.. items, item] : [.. items[..at], item, .. items[(at + 1)..]]);
            return item;
        }
    }

    /// <summary>Changes the item in its place. Null when there is no such item.</summary>
    protected T? Change(string id, Func<T, T> change)
    {
        lock (_gate)
        {
            var items = Writable();
            var at = items.FindIndex(i => i.Id == id);
            if (at < 0)
            {
                return null;
            }

            var changed = change(items[at]);
            Save([.. items[..at], changed, .. items[(at + 1)..]]);
            return changed;
        }
    }

    /// <summary>A name the user typed, on one line and not too long; the other one when nothing is left of it.</summary>
    protected static string CleanName(string name, int maxLength, string otherwise)
    {
        var clean = new string([.. name.Select(c => char.IsControl(c) ? ' ' : c)]).Trim();
        if (clean.Length > maxLength)
        {
            clean = clean[..maxLength].TrimEnd();
        }

        return clean.Length == 0 ? otherwise : clean;
    }

    /// <summary>The items in the file's text. Throws <see cref="JsonException"/> when it is not such a file.</summary>
    protected abstract IEnumerable<T> Read(string text);

    /// <summary>What <see cref="Read"/> reads.</summary>
    protected abstract void Write(Stream stream, IReadOnlyList<T> items);

    private List<T> Writable()
    {
        var items = Load();
        return _fileError is null ? items : throw new InvalidDataException($"{_fileError} Fix or delete the file, then restart the server.");
    }

    private List<T> Load()
    {
        if (_items is not null)
        {
            return _items;
        }

        _items = [];
        try
        {
            if (File.Exists(Path) && File.ReadAllText(Path) is var text && !string.IsNullOrWhiteSpace(text))
            {
                _items = [.. Read(text).DistinctBy(i => i.Id)];
            }
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            _fileError = $"{Path} can't be read, so there are no {what}: {ex.Message}";
            logger.LogError("{Error}", _fileError);
        }

        return _items;
    }

    private void Save(List<T> items)
    {
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        var temp = Path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
        {
            Write(stream, items);
            stream.Flush(flushToDisk: true);
        }

        FileReplace.Move(temp, Path);
        _items = items;
    }
}
