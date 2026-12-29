using System.Collections.Concurrent;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <param name="Thread">As Codex describes it, without what was said in it.</param>
/// <param name="Asks">Its last turn ended with a question to the user, which is not answered yet.</param>
public sealed record CodexThread(JsonElement Thread, bool Asks = false);

/// <summary>
/// The server Codex keeps in the background for its own windows, over the socket in its folder. It is only joined, never
/// started: when it does not run, no session is open. The connection stays while it is asked every second, and is closed
/// <see cref="IdleAfter"/> after the last question.
/// </summary>
internal sealed class CodexServer : IDisposable
{
    /// <summary>Enough for the end of a turn: its last messages, and what was done between them.</summary>
    private const int LastItems = 20;

    private static readonly TimeSpan IdleAfter = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan AnswerWithin = TimeSpan.FromSeconds(3);

    private readonly string _socket;
    private readonly Lock _gate = new();
    private readonly Timer _idle;
    private Connection? _connection;

    /// <summary>Of the threads at rest: when each last changed, and whether it asks something. Asked again only after a change.</summary>
    private Dictionary<string, (double? Changed, bool Asks)> _resting = [];

    public CodexServer(string folder)
    {
        _socket = Path.Combine(folder, "app-server-control", "app-server-control.sock");
        _idle = new Timer(_ => Close());
    }

    /// <summary>Codex's own folder: %USERPROFILE%\.codex, unless CODEX_HOME says otherwise.</summary>
    public static string CodexFolder() => Environment.GetEnvironmentVariable("CODEX_HOME") is { Length: > 0 } home
        ? home
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".codex");

    /// <summary>The open threads; null when its server does not run.</summary>
    public IReadOnlyList<CodexThread>? Threads()
    {
        lock (_gate)
        {
            _idle.Change(IdleAfter, Timeout.InfiniteTimeSpan);
            try
            {
                // One that was fine a second ago may have ended with its server: then once more with a new one.
                return Ask(renew: _connection is null) ?? Ask(renew: true);
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException or HttpRequestException or JsonException)
            {
                Drop();
                throw new AgentSessionsException(ex is OperationCanceledException ? "Codex did not answer in time." : $"Codex did not list its sessions ({ex.Message}).", ex);
            }
        }
    }

    public void Dispose()
    {
        _idle.Dispose();
        Close();
    }

    private IReadOnlyList<CodexThread>? Ask(bool renew)
    {
        using var timeout = new CancellationTokenSource(AnswerWithin);
        if (renew)
        {
            Drop();
            _connection = Wait(Connection.OpenAsync(_socket, timeout.Token));
        }

        if (_connection is not { Alive: true } connection)
        {
            return null;
        }

        try
        {
            return Wait(ThreadsAsync(connection, timeout.Token));
        }
        catch (ConnectionEndedException) when (!renew)
        {
            return null;
        }
    }

    /// <summary>
    /// Some questions do not hold Codex up: it asks and ends its turn, and says then that it has nothing to do. Those are
    /// found in the last messages, where they have a field of their own; nothing else of the messages is looked at.
    /// </summary>
    private async Task<IReadOnlyList<CodexThread>> ThreadsAsync(Connection connection, CancellationToken cancellationToken)
    {
        var resting = new Dictionary<string, (double?, bool)>();
        var threads = new List<CodexThread>();
        foreach (var thread in await connection.ThreadsAsync(cancellationToken).ConfigureAwait(false))
        {
            var asks = false;
            if (Text(thread, "id") is { } id && Object(thread, "status") is { } status && Text(status, "type") == "idle")
            {
                var changed = Number(thread, "updatedAt");
                asks = _resting.TryGetValue(id, out var known) && known.Changed == changed
                    ? known.Asks
                    : EndsWithQuestion(await connection.LastItemsAsync(id, LastItems, cancellationToken).ConfigureAwait(false));
                resting[id] = (changed, asks);
            }

            threads.Add(new CodexThread(thread, asks));
        }

        _resting = resting;
        return threads;
    }

    /// <param name="items">The newest first.</param>
    private static bool EndsWithQuestion(IEnumerable<JsonElement> items) => items
        .Select(i => Object(i, "item"))
        .TakeWhile(i => i is not { } item || Text(item, "type") != "userMessage")
        .Any(i => i is { } item && Text(item, "type") == "agentMessage"
            && item.TryGetProperty("questions", out var questions) && questions.ValueKind == JsonValueKind.Array && questions.GetArrayLength() > 0);

    /// <summary>The provider's loop is its own thread and waits for the answer anyway.</summary>
    private static T Wait<T>(Task<T> task) => task.GetAwaiter().GetResult();

    private void Close()
    {
        lock (_gate)
        {
            Drop();
        }
    }

    private void Drop()
    {
        _connection?.Dispose();
        _connection = null;
    }

    private sealed class ConnectionEndedException() : IOException("the connection ended");

    private sealed class Connection : IDisposable
    {
        private readonly ClientWebSocket _socket = new();
        private readonly CancellationTokenSource _closed = new();
        private readonly ConcurrentDictionary<int, TaskCompletionSource<JsonElement?>> _waiting = new();
        private readonly SemaphoreSlim _sending = new(1);
        private int _id;
        private volatile bool _ended;

        public bool Alive => !_ended;

        /// <summary>Null when nobody listens there.</summary>
        public static async Task<Connection?> OpenAsync(string path, CancellationToken cancellationToken)
        {
            var socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            try
            {
                await socket.ConnectAsync(new UnixDomainSocketEndPoint(path), cancellationToken).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is SocketException or ArgumentOutOfRangeException)
            {
                // Refused, no such file, or a path longer than a socket may have.
                socket.Dispose();
                return null;
            }
            catch
            {
                socket.Dispose();
                throw;
            }

            var connection = new Connection();
            try
            {
                using var handler = new SocketsHttpHandler
                {
                    UseProxy = false,
                    ConnectCallback = (_, _) => ValueTask.FromResult<Stream>(new NetworkStream(socket, ownsSocket: true)),
                };
                using var invoker = new HttpMessageInvoker(handler);
                await connection._socket.ConnectAsync(new Uri("ws://localhost/"), invoker, cancellationToken).ConfigureAwait(false);
                _ = connection.ListenAsync();
                await connection.AskAsync("initialize", new { clientInfo = new { name = "deskdash", title = "DeskDash", version = "1" } }, cancellationToken).ConfigureAwait(false);
                await connection.SendAsync(new { method = "initialized" }, cancellationToken).ConfigureAwait(false);
                return connection;
            }
            catch
            {
                connection.Dispose();
                socket.Dispose();
                throw;
            }
        }

        public async Task<IReadOnlyList<JsonElement>> ThreadsAsync(CancellationToken cancellationToken)
        {
            var list = await AskAsync("thread/loaded/list", new { }, cancellationToken).ConfigureAwait(false);
            if (list is not { ValueKind: JsonValueKind.Object } answer || !answer.TryGetProperty("data", out var ids) || ids.ValueKind != JsonValueKind.Array)
            {
                throw new JsonException("an answer without the list; another version of Codex may be needed");
            }

            var threads = await Task.WhenAll(ids.EnumerateArray()
                .Where(id => id.ValueKind == JsonValueKind.String)
                .Select(id => AskAsync("thread/read", new { threadId = id.GetString(), includeTurns = false }, cancellationToken))).ConfigureAwait(false);
            // One closed in between has no answer.
            return [.. threads.Select(t => t is { } read ? Object(read, "thread") : null).OfType<JsonElement>()];
        }

        /// <summary>The newest first; none when Codex does not say, as an older one.</summary>
        public async Task<IReadOnlyList<JsonElement>> LastItemsAsync(string threadId, int limit, CancellationToken cancellationToken)
        {
            var items = await AskAsync("thread/items/list", new { threadId, limit, sortDirection = "desc" }, cancellationToken).ConfigureAwait(false);
            return items is { } answer && answer.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array ? [.. data.EnumerateArray()] : [];
        }

        public void Dispose()
        {
            _ended = true;
            _closed.Cancel();
            _socket.Dispose();
        }

        /// <summary>The result; null when Codex answers with an error.</summary>
        private async Task<JsonElement?> AskAsync(string method, object parameters, CancellationToken cancellationToken)
        {
            var id = Interlocked.Increment(ref _id);
            var answer = _waiting[id] = new TaskCompletionSource<JsonElement?>(TaskCreationOptions.RunContinuationsAsynchronously);
            try
            {
                if (_ended)
                {
                    throw new ConnectionEndedException();
                }

                await SendAsync(new { id, method, @params = parameters }, cancellationToken).ConfigureAwait(false);
                return await answer.Task.WaitAsync(cancellationToken).ConfigureAwait(false);
            }
            finally
            {
                _waiting.TryRemove(id, out _);
            }
        }

        private async Task SendAsync(object message, CancellationToken cancellationToken)
        {
            await _sending.WaitAsync(cancellationToken).ConfigureAwait(false);
            try
            {
                await _socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message), WebSocketMessageType.Text, true, cancellationToken).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or ObjectDisposedException or InvalidOperationException)
            {
                throw new ConnectionEndedException();
            }
            finally
            {
                _sending.Release();
            }
        }

        /// <summary>Takes everything Codex sends: its answers go to who asked, its notices to nobody.</summary>
        private async Task ListenAsync()
        {
            var buffer = new byte[16 * 1024];
            using var message = new MemoryStream();
            try
            {
                while (true)
                {
                    var part = await _socket.ReceiveAsync(buffer, _closed.Token).ConfigureAwait(false);
                    if (part.MessageType == WebSocketMessageType.Close)
                    {
                        break;
                    }

                    message.Write(buffer, 0, part.Count);
                    if (!part.EndOfMessage)
                    {
                        continue;
                    }

                    using var document = JsonDocument.Parse(message.GetBuffer().AsMemory(0, (int)message.Length));
                    message.SetLength(0);
                    var root = document.RootElement;
                    if (Text(root, "method") is null && Number(root, "id") is { } id && _waiting.TryGetValue((int)id, out var asked))
                    {
                        asked.TrySetResult(Object(root, "result")?.Clone());
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException or ObjectDisposedException or JsonException)
            {
                // Ended, on either side.
            }

            _ended = true;
            foreach (var asked in _waiting.Values)
            {
                asked.TrySetException(new ConnectionEndedException());
            }
        }
    }
}
