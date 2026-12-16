using Microsoft.Extensions.Logging;

namespace DeskDash.Platform.Windows.Hardware;

/// <summary>
/// Sensors from the web server of the LibreHardwareMonitor application (Options → Remote Web Server → Run).
/// The app runs with administrator rights and its kernel driver, so DeskDash gets the CPU temperature
/// without them.
/// <para>
/// Callers never wait for the network: <see cref="GetCpuTemperature"/> returns the last value read and,
/// at most every <see cref="RefreshInterval"/>, starts one request in the background. A value counts for
/// <see cref="MaxAge"/>, so one slow answer doesn't make it disappear, but a closed app does.
/// </para>
/// <para>
/// The address can change while running (<see cref="SetDataUrl"/>, from the settings); null turns the web server
/// off and no requests are made.
/// </para>
/// </summary>
public sealed class LhmWebSensors : IDisposable
{
    /// <summary>The app's default address; the port is set in its Options → Remote Web Server → Port.</summary>
    public static readonly Uri DefaultDataUrl = new("http://localhost:8085/data.json");

    public static readonly TimeSpan RefreshInterval = TimeSpan.FromSeconds(2);

    public static readonly TimeSpan MaxAge = TimeSpan.FromSeconds(6);

    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(2);

    // data.json is about 100 KB on a desktop with a few network adapters.
    private const int MaxResponseBytes = 8 * 1024 * 1024;

    private readonly HttpClient _http;
    private readonly TimeProvider _time;
    private readonly ILogger<LhmWebSensors> _logger;
    private readonly CancellationTokenSource _disposed = new();
    private readonly Lock _gate = new();

    private Uri? _dataUrl;
    // Grows with every address change, so an answer from the previous address is thrown away.
    private int _generation;
    private DateTimeOffset? _lastAttempt;
    private bool _refreshing;
    private double? _cpuTemperature;
    private DateTimeOffset _cpuTemperatureAt;
    private double? _cpuPower;
    private DateTimeOffset _cpuPowerAt;
    private IReadOnlyList<LhmFan> _fans = [];
    // When the app last answered with a document we could read: the fans are as old as it.
    private DateTimeOffset? _answeredAt;
    private string _cpuFanId = "";

    // What was logged last, so the log shows changes and not every request.
    private Reachability _reported = Reachability.Unknown;

    /// <param name="dataUrl">Address of data.json; null: turned off until <see cref="SetDataUrl"/>.</param>
    /// <param name="handler">For tests; null uses a normal HTTP connection.</param>
    public LhmWebSensors(Uri? dataUrl, TimeProvider time, ILogger<LhmWebSensors> logger, HttpMessageHandler? handler = null)
    {
        _dataUrl = dataUrl;
        _time = time;
        _logger = logger;
        _http = handler is null ? new HttpClient() : new HttpClient(handler);
        _http.Timeout = RequestTimeout;
        _http.MaxResponseContentBufferSize = MaxResponseBytes;
    }

    private enum Reachability { Unknown, Unreachable, NoCpuTemperature, CpuTemperature }

    private readonly record struct Request(Uri Url, int Generation);

    /// <summary>Address of data.json; null when turned off.</summary>
    public Uri? DataUrl
    {
        get { lock (_gate) { return _dataUrl; } }
    }

    /// <summary>
    /// Changes the address (null turns it off). The last temperature is forgotten, so the CPU temperature comes only
    /// from the new address; the next <see cref="GetCpuTemperature"/> asks it at once.
    /// </summary>
    public void SetDataUrl(Uri? dataUrl)
    {
        lock (_gate)
        {
            if (dataUrl == _dataUrl)
            {
                return;
            }

            _dataUrl = dataUrl;
            _generation++;
            _cpuTemperature = null;
            _cpuPower = null;
            _fans = [];
            _answeredAt = null;
            _lastAttempt = null;
            _refreshing = false;
            _reported = Reachability.Unknown;
        }

        if (dataUrl is null)
        {
            _logger.LogInformation("LibreHardwareMonitor web server turned off");
        }
        else
        {
            _logger.LogInformation("LibreHardwareMonitor web server address changed to {Url}", dataUrl);
        }
    }

    /// <summary>Whether a CPU temperature was read within <see cref="MaxAge"/>. Doesn't start a request.</summary>
    public bool HasCpuTemperature => CurrentCpuTemperature() is not null;

    /// <summary>The last CPU temperature, or null when none was read within <see cref="MaxAge"/>. Starts a request when one is due.</summary>
    public double? GetCpuTemperature()
    {
        if (TryStartRefresh(out var request))
        {
            _ = Task.Run(() => RefreshCoreAsync(request));
        }

        return CurrentCpuTemperature();
    }

    /// <summary>Whether a CPU power was read within <see cref="MaxAge"/>. Doesn't start a request.</summary>
    public bool HasCpuPower => CurrentCpuPower() is not null;

    /// <summary>The last CPU power in watts, or null when none was read within <see cref="MaxAge"/>. Starts a request when one is due.</summary>
    public double? GetCpuPower()
    {
        if (TryStartRefresh(out var request))
        {
            _ = Task.Run(() => RefreshCoreAsync(request));
        }

        return CurrentCpuPower();
    }

    /// <summary>Which motherboard fan is the CPU's: its SensorId (LibreHardwareMonitor:CpuFan); "" picks one named "CPU", if any.</summary>
    public void SetCpuFan(string id)
    {
        lock (_gate)
        {
            _cpuFanId = id.Trim();
        }
    }

    /// <summary>The chosen CPU fan's SensorId; "" for automatic.</summary>
    public string CpuFanId
    {
        get { lock (_gate) { return _cpuFanId; } }
    }

    /// <summary>The motherboard's fans in the last answer within <see cref="MaxAge"/>; empty without one. Starts a request when one is due.</summary>
    public IReadOnlyList<LhmFan> GetFans()
    {
        if (TryStartRefresh(out var request))
        {
            _ = Task.Run(() => RefreshCoreAsync(request));
        }

        return CurrentFans();
    }

    /// <summary>The CPU fan's speed in rpm (<see cref="CpuFanChoice"/>), or null. Starts a request when one is due.</summary>
    public double? GetCpuFan()
    {
        var fans = GetFans();
        lock (_gate)
        {
            return CpuFanChoice.Pick(fans, _cpuFanId)?.Rpm;
        }
    }

    /// <summary>Where the CPU fan stands, from the last answer. Doesn't start a request.</summary>
    public CpuFanState CpuFanState
    {
        get
        {
            lock (_gate)
            {
                if (_answeredAt is not { } at || _time.GetUtcNow() - at > MaxAge)
                {
                    return CpuFanState.NoAnswer;
                }

                return _fans.Count == 0 ? CpuFanState.NoFans
                    : CpuFanChoice.Pick(_fans, _cpuFanId) is not null ? CpuFanState.Chosen
                    : _cpuFanId.Length > 0 ? CpuFanState.ChosenMissing
                    : CpuFanState.NotChosen;
            }
        }
    }

    /// <summary>Reads data.json now and waits for it (tests; normally started by <see cref="GetCpuTemperature"/>).</summary>
    internal Task RefreshAsync() => TryStartRefresh(out var request, force: true) ? RefreshCoreAsync(request) : Task.CompletedTask;

    public void Dispose()
    {
        _disposed.Cancel();
        _http.Dispose();
        _disposed.Dispose();
    }

    private bool TryStartRefresh(out Request request, bool force = false)
    {
        lock (_gate)
        {
            request = default;
            var now = _time.GetUtcNow();
            if (_dataUrl is null || _refreshing || (!force && _lastAttempt is { } last && now - last < RefreshInterval))
            {
                return false;
            }

            _refreshing = true;
            _lastAttempt = now;
            request = new Request(_dataUrl, _generation);
            return true;
        }
    }

    private double? CurrentCpuTemperature()
    {
        lock (_gate)
        {
            return _cpuTemperature is not null && _time.GetUtcNow() - _cpuTemperatureAt <= MaxAge ? _cpuTemperature : null;
        }
    }

    private IReadOnlyList<LhmFan> CurrentFans()
    {
        lock (_gate)
        {
            return _answeredAt is { } at && _time.GetUtcNow() - at <= MaxAge ? _fans : [];
        }
    }

    private double? CurrentCpuPower()
    {
        lock (_gate)
        {
            return _cpuPower is not null && _time.GetUtcNow() - _cpuPowerAt <= MaxAge ? _cpuPower : null;
        }
    }

    private async Task RefreshCoreAsync(Request request)
    {
        try
        {
            var json = await _http.GetByteArrayAsync(request.Url, _disposed.Token).ConfigureAwait(false);
            var ((temperature, power), fans) = LhmDataJson.ReadAll(json);
            lock (_gate)
            {
                if (request.Generation != _generation)
                {
                    return;
                }

                // Each value stays until MaxAge on its own, so one missing from one answer doesn't flicker.
                var now = _time.GetUtcNow();
                _fans = fans;
                _answeredAt = now;
                if (temperature is not null)
                {
                    _cpuTemperature = temperature;
                    _cpuTemperatureAt = now;
                }

                if (power is not null)
                {
                    _cpuPower = power;
                    _cpuPowerAt = now;
                }
            }

            Report(request, temperature is null ? Reachability.NoCpuTemperature : Reachability.CpuTemperature, null);
        }
        catch (Exception) when (_disposed.IsCancellationRequested)
        {
            // Shutting down.
        }
        catch (Exception ex)
        {
            // Not running, a timeout, or not the data.json we expect. The last value stays until MaxAge.
            Report(request, Reachability.Unreachable, ex);
        }
        finally
        {
            lock (_gate)
            {
                // After an address change the flag belongs to requests to the new address.
                if (request.Generation == _generation)
                {
                    _refreshing = false;
                }
            }
        }
    }

    private void Report(Request request, Reachability state, Exception? error)
    {
        Reachability previous;
        lock (_gate)
        {
            if (request.Generation != _generation)
            {
                return;
            }

            previous = _reported;
            _reported = state;
        }

        if (state == previous)
        {
            return;
        }

        switch (state)
        {
            case Reachability.CpuTemperature:
                _logger.LogInformation("CPU temperature from the LibreHardwareMonitor web server at {Url}", request.Url);
                break;
            case Reachability.NoCpuTemperature:
                _logger.LogWarning("The LibreHardwareMonitor web server at {Url} answers, but reports no CPU temperature", request.Url);
                break;
            case Reachability.Unreachable when previous == Reachability.Unknown:
                // The usual case when the app isn't installed: not worth a warning.
                _logger.LogInformation("No LibreHardwareMonitor web server at {Url} ({Error})", request.Url, error?.Message);
                break;
            case Reachability.Unreachable:
                _logger.LogWarning("The LibreHardwareMonitor web server at {Url} stopped answering ({Error})", request.Url, error?.Message);
                break;
        }
    }
}
