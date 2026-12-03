using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace DeskDash.Core.Dashboards;

/// <summary>
/// The dashboards in a folder of *.json files. Changes to the files are picked up on the next call, without a restart;
/// only changed files are read again. A file with problems is skipped and its problems are logged once, so the
/// other dashboards keep working.
/// </summary>
public sealed class DashboardFolder
{
    /// <summary>Larger files are skipped: 15 pages of 10 widgets fit in a small fraction of this.</summary>
    public const long MaxFileBytes = 1024 * 1024;

    private readonly Lock _gate = new();
    private readonly ILogger<DashboardFolder> _logger;
    private readonly Dictionary<string, Entry> _files = new(StringComparer.OrdinalIgnoreCase);
    private IReadOnlyList<Dashboard> _dashboards = [];
    private bool _missingLogged;

    public DashboardFolder(string path, ILogger<DashboardFolder>? logger = null)
    {
        Path = System.IO.Path.GetFullPath(path);
        _logger = logger ?? NullLogger<DashboardFolder>.Instance;
    }

    public string Path { get; }

    /// <summary>Every valid dashboard, sorted by name.</summary>
    public IReadOnlyList<Dashboard> All()
    {
        lock (_gate)
        {
            Refresh();
            return _dashboards;
        }
    }

    public Dashboard? Find(string id) => All().FirstOrDefault(d => d.Id == id);

    private void Refresh()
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
            if (_files.TryGetValue(path, out var entry) && entry.Stamp == stamp)
            {
                continue;
            }

            _files[path] = new Entry(stamp, Load(info));
            changed = true;
        }

        if (!changed)
        {
            return;
        }

        foreach (var gone in _files.Keys.Where(known => !paths.Contains(known, StringComparer.OrdinalIgnoreCase)).ToList())
        {
            _files.Remove(gone);
        }

        // The first file (by name) wins when two files use the same id.
        var byId = new Dictionary<string, (string File, Dashboard Dashboard)>(StringComparer.Ordinal);
        foreach (var path in paths)
        {
            if (_files[path].Dashboard is not { } dashboard)
            {
                continue;
            }

            if (byId.TryGetValue(dashboard.Id, out var first))
            {
                _logger.LogWarning("Dashboard file {File} is skipped: id '{Id}' is already used by {FirstFile}.",
                    System.IO.Path.GetFileName(path), dashboard.Id, System.IO.Path.GetFileName(first.File));
                continue;
            }

            byId[dashboard.Id] = (path, dashboard);
        }

        _dashboards = byId.Values.Select(v => v.Dashboard)
            .OrderBy(d => d.Name, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(d => d.Id, StringComparer.Ordinal)
            .ToList();
    }

    private Dashboard? Load(FileInfo file)
    {
        try
        {
            if (file.Length > MaxFileBytes)
            {
                _logger.LogWarning("Dashboard file {File} is skipped: {Bytes} bytes, more than {Max}.", file.Name, file.Length, MaxFileBytes);
                return null;
            }

            var result = DashboardJson.Read(File.ReadAllBytes(file.FullName));
            if (result.Errors.Count > 0)
            {
                _logger.LogWarning("Dashboard file {File} is skipped:{Errors}", file.Name,
                    string.Concat(result.Errors.Select(e => Environment.NewLine + "  " + e)));
            }

            return result.Dashboard;
        }
        catch (IOException ex)
        {
            // Often a file that an editor is still writing; it is read again once its time stamp changes.
            _logger.LogWarning("Dashboard file {File} could not be read: {Message}", file.Name, ex.Message);
            return null;
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning("Dashboard file {File} could not be read: {Message}", file.Name, ex.Message);
            return null;
        }
    }

    private sealed record Entry((DateTime Time, long Length) Stamp, Dashboard? Dashboard);
}
