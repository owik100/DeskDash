using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text.Json;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>One open conversation.</summary>
/// <param name="Thread">As Codex describes it, without what was said in it.</param>
/// <param name="Unanswered">What it asked and goes on without. Of one at work only when questions were asked for.</param>
/// <param name="Held">The questions and permissions it stands still for; only when questions were asked for.</param>
public sealed record CodexThread(JsonElement Thread, IReadOnlyList<CodexAskingMessage> Unanswered, IReadOnlyList<CodexRequest>? Held = null)
{
    /// <summary>One of the user, not a helper of another or a passing one of Codex itself.</summary>
    public bool IsSession => Text(Thread, "id") is not null && Text(Thread, "parentThreadId") is null
        && !(Thread.TryGetProperty("ephemeral", out var passing) && passing.ValueKind == JsonValueKind.True)
        && State is not (null or "notLoaded");

    /// <summary>active, idle and others.</summary>
    public string? State => Object(Thread, "status") is { } status ? Text(status, "type") : null;

    /// <param name="flag">What an active one waits for: waitingOnApproval or waitingOnUserInput.</param>
    public bool Waits(string flag) => State == "active" && Object(Thread, "status") is { } status
        && status.TryGetProperty("activeFlags", out var flags) && flags.ValueKind == JsonValueKind.Array
        && flags.EnumerateArray().Any(f => f.ValueKind == JsonValueKind.String && f.GetString() == flag);
}

/// <summary>Something a thread stands still for until one of Codex's windows answers.</summary>
/// <param name="Message">As Codex sent it.</param>
/// <param name="Item">For files to change: what would change, which the message does not say.</param>
public sealed record CodexRequest(JsonElement Message, JsonElement? Item = null);

/// <summary>
/// The server Codex keeps in the background for its own windows, over the socket in its folder. It is only joined, never
/// started: when it does not run, no session is open. The connection stays while it is asked every second, and is closed
/// <see cref="IdleAfter"/> after the last question.
/// </summary>
public sealed class CodexServer : IDisposable
{
    /// <summary>Enough for the end of a turn: its last messages, and what was done between them.</summary>
    private const int LastItems = 50;

    internal const string QuestionRequest = "item/tool/requestUserInput";
    internal const string CommandRequest = "item/commandExecution/requestApproval";
    internal const string FilesRequest = "item/fileChange/requestApproval";

    private static readonly TimeSpan IdleAfter = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan AnswerWithin = TimeSpan.FromSeconds(3);

    /// <summary>To take an answer; less than the device waits.</summary>
    private static readonly TimeSpan TakenWithin = TimeSpan.FromSeconds(6);

    private readonly string _socket;
    private readonly Lock _gate = new();
    private readonly Timer _idle;
    private Connection? _connection;

    private readonly TimeSpan _answerWithin;

    /// <summary>Of the threads at rest: when each last changed, and what it asks. Asked again only after a change.</summary>
    private readonly Dictionary<string, (double? Changed, IReadOnlyList<CodexAskingMessage> Unanswered)> _resting = [];

    /// <param name="answerWithin">How long it may take to answer; a test on a busy computer gives it more.</param>
    public CodexServer(string folder, TimeSpan? answerWithin = null)
    {
        Folder = folder;
        _answerWithin = answerWithin ?? AnswerWithin;
        _socket = Path.Combine(folder, "app-server-control", "app-server-control.sock");
        _idle = new Timer(_ => Close());
    }

    public string Folder { get; }

    /// <summary>Codex's own folder: %USERPROFILE%\.codex, unless CODEX_HOME says otherwise.</summary>
    public static string CodexFolder() => Environment.GetEnvironmentVariable("CODEX_HOME") is { Length: > 0 } home
        ? home
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".codex");

    /// <summary>The open threads; null when its server does not run.</summary>
    /// <param name="withQuestions">Also what those at work ask, and the questions they stand still for.</param>
    public IReadOnlyList<CodexThread>? Threads(bool withQuestions = false) => Use((connection, ct) => ThreadsAsync(connection, withQuestions, ct), _answerWithin);

    /// <summary>Sends a message of the user to a thread: into its turn while it works, else as a new one. False when it is not open.</summary>
    public bool Say(string threadId, string text) => Use(
        async (connection, ct) =>
        {
            if (await connection.AskAsync("thread/read", new { threadId, includeTurns = false }, ct).ConfigureAwait(false) is not { } read
                || Object(read, "thread") is not { } thread || new CodexThread(thread, []).State is null or "notLoaded")
            {
                return (bool?)false;
            }

            object[] input = [new { type = "text", text }];
            if (new CodexThread(thread, []).State == "active"
                && await connection.AskAsync("thread/turns/list", new { threadId, limit = 1, sortDirection = "desc" }, ct).ConfigureAwait(false) is { } turns
                && turns.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array && data.EnumerateArray().Select(t => Text(t, "id")).FirstOrDefault() is { } turnId
                && await connection.AskAsync("turn/steer", new { threadId, expectedTurnId = turnId, input }, ct).ConfigureAwait(false) is not null)
            {
                return true;
            }

            // At rest, or the turn has just ended.
            return await connection.AskAsync("turn/start", new { threadId, input }, ct).ConfigureAwait(false) is not null
                ? true
                : throw new AgentSessionsException("Codex did not take the answer.");
        },
        TakenWithin) ?? false;

    /// <summary>Answers a request of Codex, as one of its windows. False when it was answered meanwhile.</summary>
    public bool Respond(string threadId, JsonElement request, object result) => Use(
        async (connection, ct) => (bool?)await connection.RespondAsync(threadId, request, result, ct).ConfigureAwait(false), TakenWithin) ?? false;

    /// <summary>
    /// Codex keeps a session for a minute after its terminal was closed. Which one was closed it does not say, but with no
    /// terminal left it was every one of them; what still works goes on without.
    /// </summary>
    internal static IReadOnlyList<CodexThread> WithWindow(IReadOnlyList<CodexThread> threads, Func<bool> hasWindow)
    {
        static bool LeftBehind(CodexThread open) => Text(open.Thread, "originator") == "codex-tui" && open.State != "active";
        return threads.Any(LeftBehind) && !hasWindow() ? [.. threads.Where(t => !LeftBehind(t))] : threads;
    }

    /// <summary>Whether a codex runs besides its server and what keeps that up to date, both from a folder of their own.</summary>
    internal static bool HasWindow()
    {
        var running = Process.GetProcessesByName("codex");
        try
        {
            return running.Any(p =>
            {
                try
                {
                    return p.MainModule?.FileName.Contains("app-server-daemon", StringComparison.OrdinalIgnoreCase) != true;
                }
                catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or NotSupportedException)
                {
                    // Of another user, or just ended: rather one session too many than one too few.
                    return true;
                }
            });
        }
        finally
        {
            foreach (var process in running)
            {
                process.Dispose();
            }
        }
    }

    private T? Use<T>(Func<Connection, CancellationToken, Task<T>> ask, TimeSpan within)
    {
        lock (_gate)
        {
            _idle.Change(IdleAfter, Timeout.InfiniteTimeSpan);
            try
            {
                // One that was fine a second ago may have ended with its server: then once more with a new one.
                if (_connection is { Alive: true })
                {
                    try
                    {
                        return Within(ct => ask(_connection, ct), within);
                    }
                    catch (ConnectionEndedException)
                    {
                        // Below.
                    }
                }

                Drop();
                _connection = Within(ct => Connection.OpenAsync(_socket, ct), _answerWithin);
                return _connection is null ? default : Within(ct => ask(_connection, ct), within);
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException or HttpRequestException or JsonException)
            {
                Drop();
                throw new AgentSessionsException(ex is OperationCanceledException ? "Codex did not answer in time." : $"Codex gave no usable answer ({ex.Message}).", ex);
            }
        }
    }

    public void Dispose()
    {
        _idle.Dispose();
        Close();
    }

    private async Task<IReadOnlyList<CodexThread>> ThreadsAsync(Connection connection, bool withQuestions, CancellationToken cancellationToken)
    {
        var threads = new List<CodexThread>();
        foreach (var thread in await connection.ThreadsAsync(cancellationToken).ConfigureAwait(false))
        {
            var open = new CodexThread(thread, []);
            if (open.IsSession && Text(thread, "id") is { } id)
            {
                if (open.State == "idle")
                {
                    var changed = Number(thread, "updatedAt");
                    if (!_resting.TryGetValue(id, out var known) || known.Changed != changed)
                    {
                        known = _resting[id] = (changed, await UnansweredAsync(id).ConfigureAwait(false));
                    }

                    open = open with { Unanswered = known.Unanswered };
                }
                else
                {
                    _resting.Remove(id);
                    if (withQuestions && open.State == "active")
                    {
                        open = open with { Unanswered = await UnansweredAsync(id).ConfigureAwait(false) };
                    }
                }

                if (withQuestions)
                {
                    open = open with { Held = await connection.HeldAsync(id, open.Waits("waitingOnUserInput") || open.Waits("waitingOnApproval"), cancellationToken).ConfigureAwait(false) };
                }
            }

            threads.Add(open);
        }

        foreach (var gone in _resting.Keys.Except(threads.Select(t => Text(t.Thread, "id"))).OfType<string>().ToList())
        {
            _resting.Remove(gone);
        }

        return threads;

        async Task<IReadOnlyList<CodexAskingMessage>> UnansweredAsync(string id) =>
            CodexQuestions.Unanswered(await connection.LastItemsAsync(id, LastItems, cancellationToken).ConfigureAwait(false));
    }

    /// <summary>The caller is a thread of its own and waits for the answer anyway.</summary>
    private static T Within<T>(Func<CancellationToken, Task<T>> ask, TimeSpan time)
    {
        using var timeout = new CancellationTokenSource(time);
        return Task.Run(() => ask(timeout.Token)).GetAwaiter().GetResult();
    }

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

        /// <summary>The threads joined, and what each stands still for, once Codex has sent it.</summary>
        private readonly ConcurrentDictionary<string, Joined> _joined = new();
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
                await connection.AskAsync("initialize", new
                {
                    clientInfo = new { name = "deskdash", title = "DeskDash", version = "1" },
                    // For the last turn (HeldAsync).
                    capabilities = new { experimentalApi = true },
                }, cancellationToken).ConfigureAwait(false);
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

        /// <summary>
        /// What a thread stands still for. Codex sends it only to who has joined the thread, and again to one who
        /// joins later, so it is there at the next call. Which files would change is only in the last turn, which it gives
        /// with a join: a part of its protocol that may still change, so asked for apart, and only then. Left at once when it <paramref name="waits"/> no more: joined
        /// threads are kept open, and send all that happens in them.
        /// </summary>
        public async Task<IReadOnlyList<CodexRequest>> HeldAsync(string threadId, bool waits, CancellationToken cancellationToken)
        {
            if (!waits)
            {
                if (_joined.TryRemove(threadId, out _))
                {
                    await AskAsync("thread/unsubscribe", new { threadId }, cancellationToken).ConfigureAwait(false);
                }

                return [];
            }

            var added = new Joined();
            var joined = _joined.GetOrAdd(threadId, added);
            if (joined == added)
            {
                await AskAsync("thread/resume", new { threadId, excludeTurns = true }, cancellationToken).ConfigureAwait(false);
            }

            var unknown = joined.Held.Values.Select(FilesOf).OfType<string>().Where(item => !joined.Items.ContainsKey(item)).ToList();
            if (unknown.Count > 0)
            {
                var answer = await AskAsync(
                    "thread/resume", new { threadId, excludeTurns = true, initialTurnsPage = new { limit = 1, itemsView = "full" } }, cancellationToken).ConfigureAwait(false);
                foreach (var item in answer is { } resumed && Object(resumed, "initialTurnsPage") is { } page ? List(page, "data").SelectMany(turn => List(turn, "items")) : [])
                {
                    if (Text(item, "type") == "fileChange" && Text(item, "id") is { } id)
                    {
                        joined.Items[id] = item;
                    }
                }

                // Not said: asked once, not every second.
                unknown.ForEach(item => joined.Items.TryAdd(item, null));
            }

            return [.. joined.Held.OrderBy(h => h.Key.Length).ThenBy(h => h.Key, StringComparer.Ordinal)
                .Select(h => new CodexRequest(h.Value, FilesOf(h.Value) is { } item ? joined.Items.GetValueOrDefault(item) : null))];
        }

        private static IEnumerable<JsonElement> List(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var list) && list.ValueKind == JsonValueKind.Array ? list.EnumerateArray() : [];

        /// <summary>The item with the change, of a request to change files.</summary>
        private static string? FilesOf(JsonElement request) => Text(request, "method") == FilesRequest && Object(request, "params") is { } about ? Text(about, "itemId") : null;

        public async Task<bool> RespondAsync(string threadId, JsonElement request, object result, CancellationToken cancellationToken)
        {
            // Another connection than the one it was sent to, or answered on the PC.
            var id = request.GetProperty("id");
            if (_joined.GetValueOrDefault(threadId) is not { } joined || !joined.Held.TryGetValue(id.GetRawText(), out var held) || Asked(held) != Asked(request))
            {
                return false;
            }

            await SendAsync(new { id, result }, cancellationToken).ConfigureAwait(false);
            joined.Held.TryRemove(id.GetRawText(), out _);
            return true;

            // Its numbers start again with a new server.
            static string? Asked(JsonElement message) => Object(message, "params") is { } about ? $"{Text(message, "method")} {Text(about, "itemId")} {Text(about, "approvalId")}" : null;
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
        public async Task<JsonElement?> AskAsync(string method, object parameters, CancellationToken cancellationToken)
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

        /// <summary>Takes everything Codex sends: its answers go to who asked, its questions are kept, the rest is for nobody.</summary>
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
                    if (Text(root, "method") is { } method)
                    {
                        Hear(method, root);
                    }
                    else if (Number(root, "id") is { } id && _waiting.TryGetValue((int)id, out var asked))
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

        private void Hear(string method, JsonElement message)
        {
            if (Object(message, "params") is not { } about || Text(about, "threadId") is not { } threadId || !_joined.TryGetValue(threadId, out var joined))
            {
                return;
            }

            if (method is QuestionRequest or CommandRequest or FilesRequest && message.TryGetProperty("id", out var id))
            {
                joined.Held[id.GetRawText()] = message.Clone();
            }
            else if (method == "serverRequest/resolved" && about.TryGetProperty("requestId", out var resolved))
            {
                joined.Held.TryRemove(resolved.GetRawText(), out _);
            }
        }

        private sealed class Joined
        {
            /// <summary>By the id of the request.</summary>
            public ConcurrentDictionary<string, JsonElement> Held { get; } = new();

            /// <summary>The files to change, by the id of the item; null when Codex did not say.</summary>
            public ConcurrentDictionary<string, JsonElement?> Items { get; } = new();
        }
    }
}
