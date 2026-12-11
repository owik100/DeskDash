using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace DeskDash.Core.Dashboards;

/// <summary>
/// The dashboards in a folder of *.json files. Changes to the files are picked up on the next call, without a restart;
/// only changed files are read again. A file with problems is skipped and its problems are logged once, so the
/// other dashboards keep working; <see cref="Problems"/> lists them for the admin panel.
/// </summary>
public sealed class DashboardFolder
{
    /// <summary>Larger files are skipped: 15 pages of 10 widgets fit in a small fraction of this.</summary>
    public const long MaxFileBytes = 1024 * 1024;

    private readonly Lock _gate = new();
    private readonly ILogger<DashboardFolder> _logger;
    private readonly Dictionary<string, Entry> _files = new(StringComparer.OrdinalIgnoreCase);
    private IReadOnlyList<Dashboard> _dashboards = [];
    private Dictionary<string, string> _fileById = new(StringComparer.Ordinal);
    private IReadOnlyList<DashboardFileProblem> _problems = [];
    private bool _missingLogged;
    private bool _loaded;

    public DashboardFolder(string path, ILogger<DashboardFolder>? logger = null)
    {
        Path = System.IO.Path.GetFullPath(path);
        _logger = logger ?? NullLogger<DashboardFolder>.Instance;
    }

    public string Path { get; }

    /// <summary>
    /// A file was added, changed or removed since the last look (seen on any call, a save or a delete). Not raised
    /// for the first read. Raised outside any lock.
    /// </summary>
    public event Action? Changed;

    /// <summary>Every valid dashboard, sorted by name.</summary>
    public IReadOnlyList<Dashboard> All() => Look(() => _dashboards);

    public Dashboard? Find(string id) => All().FirstOrDefault(d => d.Id == id);

    /// <summary>Files that are skipped and why, sorted by file name.</summary>
    public IReadOnlyList<DashboardFileProblem> Problems() => Look(() => _problems);

    /// <summary>The file name (without folder) holding the dashboard <paramref name="id"/>, or null.</summary>
    public string? FileOf(string id) => Look(() => _fileById.TryGetValue(id, out var file) ? System.IO.Path.GetFileName(file) : null);

    /// <summary>
    /// Checks <paramref name="dashboard"/> with <see cref="DashboardRules"/> and writes it: over the file that holds
    /// its id, or to a new "{id}.json" (another free name when that file holds something else). The file is written
    /// to a temporary file first and then replaces the old one, so readers never see half of it.
    /// </summary>
    /// <returns>The problems; empty when it was saved.</returns>
    /// <exception cref="IOException">The file could not be written, also after one more try (another program holds it).</exception>
    public DashboardSaveResult Save(Dashboard dashboard)
    {
        ArgumentNullException.ThrowIfNull(dashboard);
        dashboard = DashboardProfiles.WithGrid(dashboard);
        var errors = DashboardRules.Validate(dashboard);
        if (errors.Count > 0)
        {
            return new DashboardSaveResult(errors, null, false);
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(dashboard, DashboardJson.Options);
        if (bytes.Length > MaxFileBytes)
        {
            return new DashboardSaveResult([$"The dashboard is {bytes.Length} bytes as JSON, more than {MaxFileBytes}."], null, false);
        }

        bool created;
        string path;
        lock (_gate)
        {
            Refresh();
            created = !_fileById.TryGetValue(dashboard.Id, out var existing);
            path = existing ?? FreeFileName(dashboard.Id);

            Directory.CreateDirectory(Path);
            var temp = System.IO.Path.ChangeExtension(path, ".tmp");
            try
            {
                Retry(() =>
                {
                    File.WriteAllBytes(temp, bytes);
                    File.Move(temp, path, overwrite: true);
                });
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                try
                {
                    File.Delete(temp);
                }
                catch (Exception cleanup) when (cleanup is IOException or UnauthorizedAccessException)
                {
                    // Left for the next save, which writes it again.
                }

                throw FileInUse(path, "written", ex);
            }
        }

        _logger.LogInformation("Dashboard '{Id}' {Action} {File}", dashboard.Id, created ? "created in" : "saved to", System.IO.Path.GetFileName(path));
        Look(() => true);
        return new DashboardSaveResult([], System.IO.Path.GetFileName(path), created);
    }

    /// <summary>Deletes the file holding the dashboard <paramref name="id"/>. False when there is no such dashboard.</summary>
    /// <exception cref="IOException">The file could not be deleted, also after one more try.</exception>
    public bool Delete(string id)
    {
        string? path;
        lock (_gate)
        {
            Refresh();
            if (!_fileById.TryGetValue(id, out path))
            {
                return false;
            }

            try
            {
                Retry(() => File.Delete(path));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw FileInUse(path, "deleted", ex);
            }
        }

        _logger.LogInformation("Dashboard '{Id}' deleted ({File})", id, System.IO.Path.GetFileName(path));
        Look(() => true);
        return true;
    }

    /// <summary>How long a save or delete waits before its one more try, when another program holds the file.</summary>
    private static readonly TimeSpan RetryDelay = TimeSpan.FromMilliseconds(300);

    /// <summary>
    /// Once more after a short wait: an antivirus scanning the file or an editor saving it holds it only for a moment.
    /// </summary>
    private static void Retry(Action write)
    {
        try
        {
            write();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Thread.Sleep(RetryDelay);
            write();
        }
    }

    private static IOException FileInUse(string path, string what, Exception ex) => new(
        $"{System.IO.Path.GetFileName(path)} could not be {what}: {ex.Message} Another program (an antivirus, an editor) may be using it, or it is read-only; try again.",
        ex);

    /// <summary>Refreshes under the lock, reads a result, then raises <see cref="Changed"/> outside it if needed.</summary>
    private T Look<T>(Func<T> read)
    {
        bool changed;
        T result;
        lock (_gate)
        {
            changed = Refresh();
            result = read();
        }

        if (changed)
        {
            Changed?.Invoke();
        }

        return result;
    }

    private string FreeFileName(string id)
    {
        var path = System.IO.Path.Combine(Path, id + ".json");
        for (var n = 2; File.Exists(path); n++)
        {
            path = System.IO.Path.Combine(Path, $"{id}-{n}.json");
        }

        return path;
    }

    /// <summary>Reads what changed on disk. True when something changed since the last look (never on the first read).</summary>
    private bool Refresh()
    {
        string[] paths;
        if (Directory.Exists(Path))
        {
            paths = Directory.GetFiles(Path, "*.json");
            Array.Sort(paths, StringComparer.OrdinalIgnoreCase);
            _missingLogged = false;
        }
        else
        {
            paths = [];
            if (!_missingLogged)
            {
                _logger.LogWarning("Dashboard folder {Path} does not exist; there are no dashboards.", Path);
                _missingLogged = true;
            }
        }

        var changed = _files.Keys.Any(known => !paths.Contains(known, StringComparer.OrdinalIgnoreCase));
        foreach (var path in paths)
        {
            var info = new FileInfo(path);
            var stamp = (info.LastWriteTimeUtc, info.Length);
            var known = _files.TryGetValue(path, out var entry);
            if (known && entry!.Stamp == stamp && !entry.ReadFailed)
            {
                continue;
            }

            // A file that could not be read (an editor still writing it) is tried again on every look, even when its
            // time stamp stays the same; the problem is logged once.
            var loaded = Load(info, stamp, logFailure: !known || !entry!.ReadFailed);
            if (loaded.ReadFailed && known)
            {
                // Keep what was read before, so the dashboard doesn't disappear while the file is being saved.
                _files[path] = entry! with { ReadFailed = true };
                continue;
            }

            _files[path] = loaded;
            changed = true;
        }

        if (!changed)
        {
            _loaded = true;
            return false;
        }

        foreach (var gone in _files.Keys.Where(known => !paths.Contains(known, StringComparer.OrdinalIgnoreCase)).ToList())
        {
            _files.Remove(gone);
        }

        // The first file (by name) wins when two files use the same id.
        var byId = new Dictionary<string, (string File, Dashboard Dashboard)>(StringComparer.Ordinal);
        var problems = new List<DashboardFileProblem>();
        foreach (var path in paths)
        {
            var entry = _files[path];
            var name = System.IO.Path.GetFileName(path);
            if (entry.Dashboard is not { } dashboard)
            {
                problems.Add(new DashboardFileProblem(name, entry.Errors));
                continue;
            }

            if (byId.TryGetValue(dashboard.Id, out var first))
            {
                var error = $"id '{dashboard.Id}' is already used by {System.IO.Path.GetFileName(first.File)}.";
                if (!entry.DuplicateLogged)
                {
                    _logger.LogWarning("Dashboard file {File} is skipped: {Error}", name, error);
                    _files[path] = entry with { DuplicateLogged = true };
                }

                problems.Add(new DashboardFileProblem(name, [error]));
                continue;
            }

            byId[dashboard.Id] = (path, dashboard);
        }

        _dashboards = byId.Values.Select(v => v.Dashboard)
            .OrderBy(d => d.Name, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(d => d.Id, StringComparer.Ordinal)
            .ToList();
        _fileById = byId.ToDictionary(p => p.Key, p => p.Value.File, StringComparer.Ordinal);
        _problems = problems;

        var wasLoaded = _loaded;
        _loaded = true;
        return wasLoaded;
    }

    private Entry Load(FileInfo file, (DateTime, long) stamp, bool logFailure)
    {
        try
        {
            if (file.Length > MaxFileBytes)
            {
                var error = $"{file.Length} bytes, more than {MaxFileBytes}.";
                _logger.LogWarning("Dashboard file {File} is skipped: {Error}", file.Name, error);
                return new Entry(stamp, null, [error]);
            }

            var result = DashboardJson.Read(File.ReadAllBytes(file.FullName));
            if (result.Errors.Count > 0)
            {
                _logger.LogWarning("Dashboard file {File} is skipped:{Errors}", file.Name,
                    string.Concat(result.Errors.Select(e => Environment.NewLine + "  " + e)));
            }

            return new Entry(stamp, result.Dashboard, result.Errors);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Often a file that an editor is still writing; it is read again on the next look.
            if (logFailure)
            {
                _logger.LogWarning("Dashboard file {File} could not be read, trying again: {Message}", file.Name, ex.Message);
            }

            return new Entry(stamp, null, [$"Could not be read: {ex.Message}"]) { ReadFailed = true };
        }
    }

    private sealed record Entry((DateTime Time, long Length) Stamp, Dashboard? Dashboard, IReadOnlyList<string> Errors)
    {
        public bool DuplicateLogged { get; init; }

        /// <summary>The last read failed (the file was locked); read it again on the next look.</summary>
        public bool ReadFailed { get; init; }
    }
}

/// <summary>A dashboard file that is skipped, with every problem found in it.</summary>
public sealed record DashboardFileProblem(string File, IReadOnlyList<string> Errors);

/// <param name="Errors">Empty when the dashboard was saved.</param>
/// <param name="File">The file name it was saved to.</param>
/// <param name="Created">True when no dashboard had this id before.</param>
public sealed record DashboardSaveResult(IReadOnlyList<string> Errors, string? File, bool Created)
{
    public bool Saved => Errors.Count == 0;
}
