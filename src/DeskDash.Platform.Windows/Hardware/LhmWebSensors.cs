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

    private DateTimeOffset? _lastAttempt;
    private bool _refreshing;
    private double? _cpuTemperature;
    private DateTimeOffset _cpuTemperatureAt;

    // What was logged last, so the log shows changes and not every request.
    private Reachability _reported = Reachability.Unknown;

    /// <param name="handler">For tests; null uses a normal HTTP connection.</param>
    public LhmWebSensors(Uri dataUrl, TimeProvider time, ILogger<LhmWebSensors> logger, HttpMessageHandler? handler = null)
    {
        DataUrl = dataUrl;
        _time = time;
        _logger = logger;
        _http = handler is null ? new HttpClient() : new HttpClient(handler);
        _http.Timeout = RequestTimeout;
        _http.MaxResponseContentBufferSize = MaxResponseBytes;
    }

    private enum Reachability { Unknown, Unreachable, NoCpuTemperature, CpuTemperature }

    public Uri DataUrl { get; }

    /// <summary>Whether a CPU temperature was read within <see cref="MaxAge"/>. Doesn't start a request.</summary>
    public bool HasCpuTemperature => CurrentCpuTemperature() is not null;

    /// <summary>The last CPU temperature, or null when none was read within <see cref="MaxAge"/>. Starts a request when one is due.</summary>
    public double? GetCpuTemperature()
    {
        if (TryStartRefresh())
        {
            _ = Task.Run(RefreshCoreAsync);
        }

        return CurrentCpuTemperature();
    }

    /// <summary>Reads data.json now and waits for it (tests; normally started by <see cref="GetCpuTemperature"/>).</summary>
    internal Task RefreshAsync() => TryStartRefresh(force: true) ? RefreshCoreAsync() : Task.CompletedTask;

    public void Dispose()
    {
        _disposed.Cancel();
        _http.Dispose();
        _disposed.Dispose();
    }

    private bool TryStartRefresh(bool force = false)
    {
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            if (_refreshing || (!force && _lastAttempt is { } last && now - last < RefreshInterval))
            {
                return false;
            }

            _refreshing = true;
            _lastAttempt = now;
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

    private async Task RefreshCoreAsync()
    {
        try
        {
            var json = await _http.GetByteArrayAsync(DataUrl, _disposed.Token).ConfigureAwait(false);
            var temperature = LhmDataJson.CpuTemperature(json);
            if (temperature is not null)
            {
                lock (_gate)
                {
                    _cpuTemperature = temperature;
                    _cpuTemperatureAt = _time.GetUtcNow();
                }
            }

            Report(temperature is null ? Reachability.NoCpuTemperature : Reachability.CpuTemperature, null);
        }
        catch (Exception) when (_disposed.IsCancellationRequested)
        {
            // Shutting down.
        }
        catch (Exception ex)
        {
            // Not running, a timeout, or not the data.json we expect. The last value stays until MaxAge.
            Report(Reachability.Unreachable, ex);
        }
        finally
        {
            lock (_gate)
            {
                _refreshing = false;
            }
        }
    }

    private void Report(Reachability state, Exception? error)
    {
        Reachability previous;
        lock (_gate)
        {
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
                _logger.LogInformation("CPU temperature from the LibreHardwareMonitor web server at {Url}", DataUrl);
                break;
            case Reachability.NoCpuTemperature:
                _logger.LogWarning("The LibreHardwareMonitor web server at {Url} answers, but reports no CPU temperature", DataUrl);
                break;
            case Reachability.Unreachable when previous == Reachability.Unknown:
                // The usual case when the app isn't installed: not worth a warning.
                _logger.LogInformation("No LibreHardwareMonitor web server at {Url} ({Error})", DataUrl, error?.Message);
                break;
            case Reachability.Unreachable:
                _logger.LogWarning("The LibreHardwareMonitor web server at {Url} stopped answering ({Error})", DataUrl, error?.Message);
                break;
        }
    }
}
