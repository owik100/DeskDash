using DeskDash.Core.Devices;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Server.Logs;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Usb;
using Microsoft.Extensions.Primitives;

namespace DeskDash.Server.Hosting;

/// <summary>
/// Applies the settings while the server runs: whenever the configuration reloads (settings.json saved by the admin
/// panel or by hand) the LibreHardwareMonitor address, the HTTP lease and phones on USB change at once. The port
/// needs a restart.
/// A file that is not valid JSON (e.g. half-edited) changes nothing: the current settings stay until it is fixed.
/// Values that can't be used are logged and their previous value kept.
/// </summary>
public sealed class LiveSettings : IHostedService, IDisposable
{
    private readonly IConfiguration _configuration;
    private readonly SettingsFile _file;
    private readonly DemandTracker _demand;
    private readonly LhmWebSensors? _lhm;
    private readonly UsbForwarder? _usb;
    private readonly LogSwitch? _logs;
    private readonly NetworkProvider? _network;
    private readonly PingProvider? _ping;
    private readonly ConnectedClients? _clients;
    private readonly DeviceRegistry? _devices;
    private readonly ILogger<LiveSettings> _logger;
    private readonly Lock _gate = new();
    private IDisposable? _watch;

    private DeskSettings _current;
    private IReadOnlyList<string> _problems;
    private string? _fileError;

    public LiveSettings(
        IConfiguration configuration,
        SettingsFile file,
        DemandTracker demand,
        IServiceProvider services,
        ILogger<LiveSettings> logger)
    {
        _configuration = configuration;
        _file = file;
        _demand = demand;
        _lhm = services.GetService<LhmWebSensors>(); // Windows only
        _usb = services.GetService<UsbForwarder>();
        _logs = services.GetService<LogSwitch>();
        _network = services.GetService<NetworkProvider>();
        _ping = services.GetService<PingProvider>();
        _clients = services.GetService<ConnectedClients>();
        _devices = services.GetService<DeviceRegistry>();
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
            if (next == _current)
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
        _demand.LeaseDuration = TimeSpan.FromSeconds(settings.HttpLeaseSeconds);
        _lhm?.SetDataUrl(settings.LibreHardwareMonitorDataUrl);
        _lhm?.SetCpuFan(settings.CpuFan);
        _usb?.Configure(settings.UsbAutoForward, settings.AdbPath);
        _network?.SetAdapter(settings.NetworkAdapter);
        _ping?.SetHost(settings.PingHost);
        if (_logs is not null)
        {
            _logs.WriteToFile = settings.LogsToFile;
        }

        if (!settings.BrowserEnabled)
        {
            DisconnectBrowsers();
        }
    }

    /// <summary>Browser access off: close the open hub connections of every paired browser at once.</summary>
    private void DisconnectBrowsers()
    {
        if (_clients is null || _devices is null)
        {
            return;
        }

        foreach (var device in _devices.All())
        {
            if (device.Kind != DeviceKind.Browser)
            {
                continue;
            }

            var closed = _clients.Disconnect(device.Id);
            if (closed > 0)
            {
                _logger.LogInformation("Browser access is off: closed {Count} connection(s) of {Name}", closed, device.Name);
            }
        }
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
        if (after.HttpLeaseSeconds != before.HttpLeaseSeconds)
        {
            _logger.LogInformation("Settings: HTTP lease is now {Seconds} s", after.HttpLeaseSeconds);
        }

        if (after.LogsToFile != before.LogsToFile)
        {
            _logger.LogInformation("Settings: the log is {State} written to logs\\ in the data folder", after.LogsToFile ? "now" : "no longer");
        }

        if (after.Port != before.Port)
        {
            _logger.LogInformation("Settings: the server will listen on port {Port} after a restart", after.Port);
        }

        if (after.NetworkAdapter != before.NetworkAdapter)
        {
            _logger.LogInformation("Settings: network card is now {Adapter}", after.NetworkAdapter.Length == 0 ? "automatic" : after.NetworkAdapter);
        }

        if (after.PingHost != before.PingHost)
        {
            _logger.LogInformation("Settings: ping goes to {Host}", after.PingHost.Length == 0 ? "nowhere (turned off)" : after.PingHost);
        }

        if (after.CpuFan != before.CpuFan)
        {
            _logger.LogInformation("Settings: CPU fan is now {Fan}", after.CpuFan.Length == 0 ? "automatic (a fan named CPU)" : after.CpuFan);
        }

        // The LibreHardwareMonitor address change is logged by LhmWebSensors itself.
    }
}
