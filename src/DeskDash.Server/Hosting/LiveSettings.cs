using DeskDash.Core.Data;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Primitives;

namespace DeskDash.Server.Hosting;

/// <summary>
/// Applies the settings while the server runs: whenever the configuration reloads (settings.json saved by the admin
/// panel or by hand) the thresholds, the LibreHardwareMonitor address and the HTTP lease change at once. The port
/// needs a restart. A file that is not valid JSON (e.g. half-edited) changes nothing: the current
/// settings stay until it is fixed. Values that can't be used are logged and their previous value kept. Clients are
/// told "CatalogChanged" when thresholds change, since the catalog carries them.
/// </summary>
public sealed class LiveSettings : IHostedService, IDisposable
{
    private readonly IConfiguration _configuration;
    private readonly SettingsFile _file;
    private readonly IDataStore _store;
    private readonly DemandTracker _demand;
    private readonly LhmWebSensors? _lhm;
    private readonly IHubContext<DeskHub, IDeskClient>? _hub;
    private readonly ILogger<LiveSettings> _logger;
    private readonly Lock _gate = new();
    private IDisposable? _watch;

    private DeskSettings _current;
    private IReadOnlyList<string> _problems;
    private string? _fileError;

    public LiveSettings(
        IConfiguration configuration,
        SettingsFile file,
        IDataStore store,
        DemandTracker demand,
        IServiceProvider services,
        ILogger<LiveSettings> logger)
    {
        _configuration = configuration;
        _file = file;
        _store = store;
        _demand = demand;
        _lhm = services.GetService<LhmWebSensors>(); // Windows only
        _hub = services.GetService<IHubContext<DeskHub, IDeskClient>>();
        _logger = logger;
        _fileError = file.Check();
        _current = DeskSettings.Read(configuration, DeskSettings.Defaults, out _problems);
    }

    /// <summary>The settings in use (the port as set, not necessarily as running; see <see cref="ListenSettings"/>).</summary>
    public DeskSettings Current
    {
        get { lock (_gate) { return _current; } }
    }

    /// <summary>Values in the configuration that can't be used, with what is used instead.</summary>
    public IReadOnlyList<string> Problems
    {
        get { lock (_gate) { return _problems; } }
    }

    /// <summary>What is wrong with settings.json, or null.</summary>
    public string? FileError
    {
        get { lock (_gate) { return _fileError; } }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            if (_fileError is not null)
            {
                _logger.LogWarning("{Error} The server uses the default settings until the file is fixed.", _fileError);
            }

            LogProblems(_problems);
            Apply(_current);
        }

        _watch = ChangeToken.OnChange(_configuration.GetReloadToken, Refresh);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _watch?.Dispose();
        return Task.CompletedTask;
    }

    public void Dispose() => _watch?.Dispose();

    /// <summary>Reads the configuration again and applies what changed. Called on every reload; safe to call more often.</summary>
    public void Refresh()
    {
        lock (_gate)
        {
            var fileError = _file.Check();
            if (fileError is not null)
            {
                if (fileError != _fileError)
                {
                    _logger.LogWarning("{Error} The current settings stay until the file is fixed.", fileError);
                }

                _fileError = fileError;
                return;
            }

            if (_fileError is not null)
            {
                _logger.LogInformation("{Path} is valid again", _file.Path);
                _fileError = null;
            }

            var next = DeskSettings.Read(_configuration, _current, out var problems);
            if (!problems.SequenceEqual(_problems))
            {
                LogProblems(problems);
            }

            _problems = problems;
            if (next.SameAs(_current))
            {
                return;
            }

            Apply(next);
            LogChanges(_current, next);
            _current = next;
        }
    }

    private void Apply(DeskSettings settings)
    {
        if (!settings.SameThresholds(_store.Thresholds))
        {
            _store.SetThresholds(settings.Thresholds);
            TellCatalogChanged();
        }

        _demand.LeaseDuration = TimeSpan.FromSeconds(settings.HttpLeaseSeconds);
        _lhm?.SetDataUrl(settings.LibreHardwareMonitorDataUrl);
    }

    private void TellCatalogChanged()
    {
        if (_hub is null)
        {
            return;
        }

        _ = _hub.Clients.All.CatalogChanged().ContinueWith(
            t => _logger.LogWarning(t.Exception, "Could not tell clients the catalog changed"),
            CancellationToken.None,
            TaskContinuationOptions.OnlyOnFaulted,
            TaskScheduler.Default);
    }

    private void LogProblems(IReadOnlyList<string> problems)
    {
        foreach (var problem in problems)
        {
            _logger.LogWarning("Settings: {Problem}", problem);
        }
    }

    private void LogChanges(DeskSettings before, DeskSettings after)
    {
        if (!after.SameThresholds(before.Thresholds))
        {
            _logger.LogInformation("Settings: thresholds changed ({Count} keys)", after.Thresholds.Count);
        }

        if (after.HttpLeaseSeconds != before.HttpLeaseSeconds)
        {
            _logger.LogInformation("Settings: HTTP lease is now {Seconds} s", after.HttpLeaseSeconds);
        }

        if (after.Port != before.Port)
        {
            _logger.LogInformation("Settings: the server will listen on port {Port} after a restart", after.Port);
        }

        // The LibreHardwareMonitor address change is logged by LhmWebSensors itself.
    }
}
