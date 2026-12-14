namespace DeskDash.Server.Usb;

/// <summary>
/// Phones on a USB cable (Android, USB debugging on): while "Usb:AutoForward" is on, watches the devices adb sees
/// and runs "adb reverse" for each phone that is ready, so the phone reaches this server at localhost:port, also
/// without Wi-Fi. The forward goes away when the cable is unplugged and is set again when it is plugged back in.
/// Turning the setting off removes the forwards of the phones still connected and stops watching; so does stopping
/// the server (a hosted service for that alone).
/// Off by default: it starts the adb server, a program of its own (shared with Android Studio, Expo...).
/// </summary>
public sealed class UsbForwarder : IHostedService, IDisposable
{
    /// <summary>How long to wait before trying again when adb is missing or failed.</summary>
    public static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(10);

    /// <summary>How long stopping the server waits for the forwards to be removed.</summary>
    public static readonly TimeSpan StopLimit = TimeSpan.FromSeconds(5);

    private readonly IAdb _adb;
    private readonly Func<int?> _port;
    private readonly ILogger<UsbForwarder> _logger;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, UsbDeviceStatus> _devices = new();

    private bool _enabled;
    private string? _adbPath;
    private CancellationTokenSource? _run;
    private Task _loop = Task.CompletedTask;
    private UsbState _state = UsbState.Off;
    private string? _foundAdb;
    private string? _message;

    /// <param name="port">The port the server listens on; null until it has started.</param>
    public UsbForwarder(IAdb adb, Func<int?> port, ILogger<UsbForwarder> logger)
    {
        _adb = adb;
        _port = port;
        _logger = logger;
    }

    /// <summary>What the panel shows: whether it runs, adb, and each device.</summary>
    public UsbStatus Status
    {
        get
        {
            lock (_gate)
            {
                return new UsbStatus(_state, _foundAdb, _message, _devices.Values.OrderBy(d => d.Serial, StringComparer.Ordinal).ToList());
            }
        }
    }

    /// <summary>
    /// Applies the settings ("Usb:AutoForward", "Usb:AdbPath"); called at start and on every settings change. Returns
    /// at once; the work runs in the background, one change after the other.
    /// </summary>
    public void Configure(bool enabled, string? adbPath)
    {
        lock (_gate)
        {
            adbPath = string.IsNullOrWhiteSpace(adbPath) ? null : adbPath.Trim();
            if (enabled == _enabled && adbPath == _adbPath)
            {
                return;
            }

            var wasEnabled = _enabled;
            _enabled = enabled;
            _adbPath = adbPath;
            _run?.Cancel();
            _run?.Dispose();
            _run = enabled ? new CancellationTokenSource() : null;
            var token = _run?.Token ?? CancellationToken.None;
            var previous = _loop;

            if (enabled)
            {
                _logger.LogInformation("USB: setting up phones on a USB cable automatically");
            }
            else if (wasEnabled)
            {
                _logger.LogInformation("USB: no longer setting up phones on a USB cable");
            }

            _loop = Task.Run(async () =>
            {
                try
                {
                    await previous.ConfigureAwait(false);
                }
                catch (Exception)
                {
                    // Logged by the previous run; the new settings still apply.
                }

                if (enabled)
                {
                    await RunAsync(adbPath, token);
                }
                else if (wasEnabled)
                {
                    await RemoveForwardsAsync();
                }
            });
        }
    }

    /// <summary>Waits until the background work for the last <see cref="Configure"/> is done (for tests and shutdown).</summary>
    public Task Idle()
    {
        lock (_gate)
        {
            return _loop;
        }
    }

    /// <summary>Nothing to start: <see cref="Configure"/> does it once the settings are read.</summary>
    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>
    /// When the server stops: removes the forwards it made, as turning the setting off does, so a phone's
    /// localhost:port does not lead to whatever listens on the port later. Waits at most <see cref="StopLimit"/>; the
    /// next start sets them again.
    /// </summary>
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        bool enabled;
        string? adbPath;
        lock (_gate)
        {
            enabled = _enabled;
            adbPath = _adbPath;
        }

        if (enabled)
        {
            Configure(false, adbPath);
        }

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(StopLimit);
        try
        {
            await Idle().WaitAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            _logger.LogInformation("USB: stopped before the forwards were removed");
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _run?.Cancel();
            _run?.Dispose();
            _run = null;
        }
    }

    private async Task RunAsync(string? configured, CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try
            {
                await WatchAsync(configured, token);
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex) when (ex is AdbException or IOException or System.Net.Sockets.SocketException or System.ComponentModel.Win32Exception)
            {
                SetState(UsbState.Error, ex.Message, clearDevices: true);
                _logger.LogWarning("USB: {Error}; trying again in {Seconds} s", ex.Message, RetryDelay.TotalSeconds);
            }
            catch (Exception ex)
            {
                // Not expected; the loop keeps going, so phones are set up again once it passes.
                SetState(UsbState.Error, ex.Message, clearDevices: true);
                _logger.LogError(ex, "USB: unexpected error; trying again in {Seconds} s", RetryDelay.TotalSeconds);
            }

            try
            {
                await Task.Delay(RetryDelay, token);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task WatchAsync(string? configured, CancellationToken token)
    {
        var adb = _adb.Locate(configured);
        lock (_gate)
        {
            _foundAdb = adb;
        }

        if (adb is null)
        {
            SetState(UsbState.NoAdb,
                configured is null
                    ? "adb (Android platform-tools) was not found in PATH, ANDROID_HOME or Android Studio's SDK folder. Install it or set its path."
                    : $"adb was not found at {configured}.",
                clearDevices: true);
            return;
        }

        int? listening;
        while ((listening = _port()) is null)
        {
            await Task.Delay(500, token);
        }

        var port = listening.Value;
        SetState(UsbState.Starting, null, clearDevices: false);

        IAsyncEnumerator<IReadOnlyList<AdbDevice>>? enumerator = null;
        try
        {
            try
            {
                enumerator = _adb.TrackDevicesAsync(token).GetAsyncEnumerator(token);
                if (!await enumerator.MoveNextAsync())
                {
                    throw new AdbException("The adb server stopped.");
                }
            }
            catch (AdbNotRunningException)
            {
                if (enumerator is not null)
                {
                    await enumerator.DisposeAsync();
                    enumerator = null;
                }

                _logger.LogInformation("USB: starting the adb server ({Adb})", adb);
                await _adb.StartServerAsync(adb, token);
                enumerator = _adb.TrackDevicesAsync(token).GetAsyncEnumerator(token);
                if (!await enumerator.MoveNextAsync())
                {
                    throw new AdbException("The adb server stopped.");
                }
            }

            SetState(UsbState.Watching, null, clearDevices: false);
            do
            {
                await UpdateAsync(adb, port, enumerator.Current, token);
            }
            while (await enumerator.MoveNextAsync());

            throw new AdbException("The adb server stopped (adb kill-server, or another program restarted it).");
        }
        finally
        {
            if (enumerator is not null)
            {
                await enumerator.DisposeAsync();
            }
        }
    }

    /// <summary>A new device list: forwards for phones that became ready, forgets those that left.</summary>
    private async Task UpdateAsync(string adb, int port, IReadOnlyList<AdbDevice> devices, CancellationToken token)
    {
        List<AdbDevice> toForward;
        lock (_gate)
        {
            foreach (var gone in _devices.Keys.Where(serial => devices.All(d => d.Serial != serial)).ToList())
            {
                _devices.Remove(gone);
                _logger.LogInformation("USB: {Serial} disconnected", gone);
            }

            toForward = [];
            foreach (var device in devices)
            {
                var known = _devices.GetValueOrDefault(device.Serial);
                var forwarded = device.IsReady && known is { Forwarded: true } && known.Port == port;
                // A failed adb reverse is tried again when the phone's state changes or it is plugged in again,
                // not on every list adb sends.
                var failed = known?.State == device.State ? known.Error : null;
                _devices[device.Serial] = new UsbDeviceStatus(device.Serial, device.State, forwarded, forwarded ? port : null, failed);
                if (device.IsReady && !forwarded && failed is null)
                {
                    toForward.Add(device);
                }
            }
        }

        foreach (var device in toForward)
        {
            string? error = null;
            try
            {
                await _adb.ReverseAsync(adb, device.Serial, port, token);
                _logger.LogInformation("USB: {Serial} reaches this server at localhost:{Port}", device.Serial, port);
            }
            catch (Exception ex) when (ex is AdbException or IOException or System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                error = ex.Message;
                _logger.LogWarning("USB: adb reverse for {Serial} failed: {Error}", device.Serial, ex.Message);
            }

            lock (_gate)
            {
                if (_devices.TryGetValue(device.Serial, out var current) && current.State == device.State)
                {
                    _devices[device.Serial] = current with { Forwarded = error is null, Port = error is null ? port : null, Error = error };
                }
            }
        }
    }

    /// <summary>After turning off: the phones still connected lose the forward, so nothing reaches the server through it.</summary>
    private async Task RemoveForwardsAsync()
    {
        List<UsbDeviceStatus> forwarded;
        string? adb;
        lock (_gate)
        {
            adb = _foundAdb;
            forwarded = _devices.Values.Where(d => d is { Forwarded: true, Port: not null }).ToList();
            _devices.Clear();
            _state = UsbState.Off;
            _message = null;
        }

        if (adb is null)
        {
            return;
        }

        foreach (var device in forwarded)
        {
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                await _adb.RemoveReverseAsync(adb, device.Serial, device.Port!.Value, timeout.Token);
                _logger.LogInformation("USB: removed the forward for {Serial}", device.Serial);
            }
            catch (Exception ex) when (ex is AdbException or IOException or OperationCanceledException or System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                // Unplugged meanwhile, or adb stopped: the forward is gone with it.
                _logger.LogInformation("USB: could not remove the forward for {Serial}: {Error}", device.Serial, ex.Message);
            }
        }
    }

    private void SetState(UsbState state, string? message, bool clearDevices)
    {
        lock (_gate)
        {
            // A late update from a loop that was just turned off must not bring it back.
            if (!_enabled)
            {
                return;
            }

            _state = state;
            _message = message;
            if (clearDevices)
            {
                _devices.Clear();
            }
        }
    }
}

public enum UsbState
{
    /// <summary>The setting is off.</summary>
    Off,

    /// <summary>adb was not found.</summary>
    NoAdb,

    /// <summary>Connecting to the adb server (starting it when needed).</summary>
    Starting,

    /// <summary>Watching for phones.</summary>
    Watching,

    /// <summary>adb failed; tried again shortly.</summary>
    Error,
}

/// <param name="Adb">The adb program found, or null.</param>
/// <param name="Message">Why it does not watch (no adb, an error), or null.</param>
public sealed record UsbStatus(UsbState State, string? Adb, string? Message, IReadOnlyList<UsbDeviceStatus> Devices);

/// <param name="State">As adb says: "device" (ready), "unauthorized" (allow USB debugging on the phone), "offline"...</param>
/// <param name="Forwarded">The phone reaches this server at localhost:<paramref name="Port"/>.</param>
/// <param name="Error">Why adb reverse failed, or null.</param>
public sealed record UsbDeviceStatus(string Serial, string State, bool Forwarded, int? Port, string? Error);
