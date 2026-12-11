namespace DeskDash.Server.Logs;

/// <summary>One log line, as the admin panel's Logs tab shows it.</summary>
/// <param name="Id">Grows by one with every line; the panel asks for the lines after the last it has.</param>
/// <param name="Level">"trce", "dbug", "info", "warn", "fail" or "crit", as in the console.</param>
public sealed record LogEntry(long Id, DateTimeOffset Time, string Level, string Category, string Message, string? Exception);

/// <summary>
/// The last <see cref="Capacity"/> log lines in memory, for the live view in the admin panel. Filled by
/// <see cref="MemoryLoggerProvider"/> whether or not the log is also written to a file.
/// </summary>
public sealed class LogBuffer
{
    public const int Capacity = 2000;

    private readonly LogEntry?[] _entries = new LogEntry?[Capacity];
    private readonly Lock _gate = new();
    private long _lastId;

    /// <summary>The id of the newest line; 0 before the first.</summary>
    public long LastId
    {
        get { lock (_gate) { return _lastId; } }
    }

    public void Add(DateTimeOffset time, string level, string category, string message, string? exception)
    {
        lock (_gate)
        {
            _lastId++;
            _entries[_lastId % Capacity] = new LogEntry(_lastId, time, level, category, message, exception);
        }
    }

    /// <summary>
    /// Up to <paramref name="limit"/> lines after <paramref name="afterId"/>, oldest first; the newest ones when there
    /// are more. Missed: lines after <paramref name="afterId"/> that are gone from memory or left out by the limit.
    /// </summary>
    public (IReadOnlyList<LogEntry> Entries, bool Missed) After(long afterId, int limit)
    {
        lock (_gate)
        {
            // An id the server never gave: it restarted since (ids start again at 1), so everything is new.
            if (afterId > _lastId)
            {
                afterId = 0;
            }

            var oldest = Math.Max(1, _lastId - Capacity + 1);
            var first = Math.Max(afterId + 1, oldest);
            first = Math.Max(first, _lastId - limit + 1);
            var entries = new List<LogEntry>();
            for (var id = first; id <= _lastId; id++)
            {
                entries.Add(_entries[id % Capacity]!);
            }

            return (entries, first > afterId + 1 && afterId < _lastId);
        }
    }
}

/// <summary>Whether the log is written to the file; set by LiveSettings from "Logs:WriteToFile".</summary>
public sealed class LogSwitch(bool writeToFile)
{
    private volatile bool _writeToFile = writeToFile;

    public bool WriteToFile
    {
        get => _writeToFile;
        set => _writeToFile = value;
    }
}

/// <summary>Puts every log line into the <see cref="LogBuffer"/>; levels from "Logging:LogLevel", as for the console.</summary>
[ProviderAlias("Memory")]
public sealed class MemoryLoggerProvider(LogBuffer buffer, TimeProvider time) : ILoggerProvider
{
    public ILogger CreateLogger(string categoryName) => new MemoryLogger(buffer, time, categoryName);

    public void Dispose()
    {
    }

    private sealed class MemoryLogger(LogBuffer buffer, TimeProvider time, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
            {
                buffer.Add(time.GetLocalNow(), LogLevels.Short(logLevel), category, formatter(state, exception), exception?.ToString());
            }
        }
    }
}

public static class LogLevels
{
    /// <summary>The console's four-letter names.</summary>
    public static string Short(LogLevel level) => level switch
    {
        LogLevel.Trace => "trce",
        LogLevel.Debug => "dbug",
        LogLevel.Information => "info",
        LogLevel.Warning => "warn",
        LogLevel.Error => "fail",
        _ => "crit",
    };
}
