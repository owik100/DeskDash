using System.Text;
using System.Threading.Channels;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The log in the data folder (logs\deskdash-2026-12-10.log), so a server running in the background, without a
/// console, still tells what happened. One file a day, kept <see cref="KeepDays"/> days. Lines go through a queue and
/// are appended in batches; the file is opened only to append, so it can be read (and deleted) any time.
/// The levels come from "Logging:LogLevel", as for the console.
/// </summary>
[ProviderAlias("File")]
public sealed class FileLoggerProvider : ILoggerProvider
{
    public const int KeepDays = 7;

    private readonly string _folder;
    private readonly TimeProvider _time;
    private readonly Channel<string> _lines = Channel.CreateUnbounded<string>(new UnboundedChannelOptions { SingleReader = true });
    private readonly Task _writer;
    private DateOnly _cleanedOn;

    public FileLoggerProvider(string folder, TimeProvider time)
    {
        _folder = folder;
        _time = time;
        _writer = Task.Run(WriteAsync);
    }

    /// <summary>Today's file.</summary>
    public string CurrentFile => FileFor(Today());

    public ILogger CreateLogger(string categoryName) => new FileLogger(this, categoryName);

    public void Dispose()
    {
        _lines.Writer.TryComplete();
        // What is still queued, but never long: the server is stopping.
        _writer.Wait(TimeSpan.FromSeconds(2));
    }

    internal void Add(string line) => _lines.Writer.TryWrite(line);

    internal DateTimeOffset Now() => _time.GetLocalNow();

    private DateOnly Today() => DateOnly.FromDateTime(_time.GetLocalNow().DateTime);

    private string FileFor(DateOnly day) => Path.Combine(_folder, $"deskdash-{day:yyyy-MM-dd}.log");

    private async Task WriteAsync()
    {
        var batch = new StringBuilder();
        while (await _lines.Reader.WaitToReadAsync())
        {
            batch.Clear();
            while (batch.Length < 64 * 1024 && _lines.Reader.TryRead(out var line))
            {
                batch.Append(line);
            }

            var today = Today();
            try
            {
                if (today != _cleanedOn)
                {
                    Directory.CreateDirectory(_folder);
                    DeleteOld(today);
                    _cleanedOn = today;
                }

                await File.AppendAllTextAsync(FileFor(today), batch.ToString());
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // A full disk or a locked file: these lines are lost, the console still has them.
            }
        }
    }

    private void DeleteOld(DateOnly today)
    {
        foreach (var file in Directory.EnumerateFiles(_folder, "deskdash-*.log"))
        {
            var name = Path.GetFileNameWithoutExtension(file)["deskdash-".Length..];
            if (DateOnly.TryParseExact(name, "yyyy-MM-dd", out var day) && day < today.AddDays(-(KeepDays - 1)))
            {
                File.Delete(file);
            }
        }
    }

    private sealed class FileLogger(FileLoggerProvider provider, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(logLevel))
            {
                return;
            }

            var line = new StringBuilder()
                .Append(provider.Now().ToString("yyyy-MM-dd HH:mm:ss.fff "))
                .Append(Level(logLevel)).Append(' ')
                .Append(category).Append(": ")
                .Append(formatter(state, exception));
            if (exception is not null)
            {
                line.AppendLine().Append(exception);
            }

            provider.Add(line.AppendLine().ToString());
        }

        private static string Level(LogLevel level) => level switch
        {
            LogLevel.Trace => "trce",
            LogLevel.Debug => "dbug",
            LogLevel.Information => "info",
            LogLevel.Warning => "warn",
            LogLevel.Error => "fail",
            _ => "crit",
        };
    }
}
