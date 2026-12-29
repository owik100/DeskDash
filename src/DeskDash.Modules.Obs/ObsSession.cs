using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using DeskDash.Core.Obs;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Obs;

/// <summary>OBS said no to a request.</summary>
/// <param name="code">RequestStatus of obs-websocket.</param>
internal sealed class ObsRefusal(int code, string? comment) : PlatformException(comment is { Length: > 0 } ? $"OBS: {comment}" : $"OBS refused (code {code})")
{
    public int Code { get; } = code;
}

/// <summary>
/// One connection by the obs-websocket 5 protocol (JSON messages { "op", "d" }): OBS says hello with a challenge, gets the
/// answer made from the password, and then takes requests and sends events. Once ended it stays so; <see cref="ObsConnection"/>
/// opens the next one.
/// </summary>
internal sealed class ObsSession : IDisposable
{
    private const string Protocol = "obswebsocket.json";
    private const int MaxMessageBytes = 8 * 1024 * 1024;

    // OpCodes.
    private const int Hello = 0;
    private const int Identify = 1;
    private const int Identified = 2;
    private const int Event = 5;
    private const int Request = 6;
    private const int Response = 7;

    /// <summary>Events of the General (OBS exits), Config (scene collections) and Inputs (sources, their mute) categories.</summary>
    private const int Events = 1 | 2 | 8;

    private const int CloseWrongPassword = 4009;
    private const int CloseEndedByUser = 4011;

    /// <summary>For each step of connecting and each answer.</summary>
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(3);

    /// <summary>Changing the scene collection counts as over after this, should its end never be told.</summary>
    private static readonly TimeSpan LongestChange = TimeSpan.FromSeconds(30);

    private readonly ClientWebSocket _socket;
    private readonly TimeProvider _time;
    private readonly SemaphoreSlim _sending = new(1, 1);
    private readonly ConcurrentDictionary<string, TaskCompletionSource<JsonElement>> _waiting = new(StringComparer.Ordinal);
    private int _requests;
    private int _inputsVersion;
    private long _changingSince;
    private volatile bool _ended;

    private ObsSession(ClientWebSocket socket, TimeProvider time)
    {
        _socket = socket;
        _time = time;
    }

    public bool IsOpen => !_ended;

    /// <summary>Ended with Kick in OBS' list of sessions: it asks not to come back.</summary>
    public bool EndedByUser { get; private set; }

    /// <summary>Changes whenever the sources or what is muted may have: then they are worth reading again.</summary>
    public int InputsVersion => Volatile.Read(ref _inputsVersion);

    /// <summary>OBS is swapping its scene collection; a request now could crash it.</summary>
    public bool IsChangingScenes => Interlocked.Read(ref _changingSince) is var since and not 0 && _time.GetElapsedTime(since) < LongestChange;

    /// <exception cref="ObsException">OBS can't be reached, or doesn't let in.</exception>
    public static async Task<ObsSession> OpenAsync(ObsAccess access, Func<bool> isRunning, TimeProvider time, CancellationToken cancellationToken)
    {
        var socket = new ClientWebSocket();
        socket.Options.AddSubProtocol(Protocol);
        socket.Options.Proxy = null;
        var session = new ObsSession(socket, time);
        try
        {
            await session.ConnectAsync(access, isRunning, cancellationToken);
        }
        catch
        {
            session.Dispose();
            throw;
        }

        _ = session.ReadAsync();
        return session;
    }

    /// <summary>The answer's responseData; undefined when it has none.</summary>
    /// <exception cref="ObsRefusal">OBS said no.</exception>
    /// <exception cref="ObsException">The connection ended.</exception>
    public async Task<JsonElement> AskAsync(string request, JsonObject? data, CancellationToken cancellationToken)
    {
        var id = Interlocked.Increment(ref _requests).ToString(CultureInfo.InvariantCulture);
        var waiting = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        _waiting[id] = waiting;
        try
        {
            // Ended in the meantime: nobody would answer any more.
            if (_ended)
            {
                throw new ObsException(ObsProblem.NotRunning);
            }

            var body = new JsonObject { ["requestType"] = request, ["requestId"] = id };
            if (data is not null)
            {
                body["requestData"] = data;
            }

            using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            limit.CancelAfter(Patience);
            await SendAsync(Request, body, limit.Token);
            var answer = await waiting.Task.WaitAsync(limit.Token);
            var status = answer.GetProperty("requestStatus");
            if (!status.GetProperty("result").GetBoolean())
            {
                throw new ObsRefusal(status.GetProperty("code").GetInt32(), status.TryGetProperty("comment", out var comment) ? comment.GetString() : null);
            }

            return answer.TryGetProperty("responseData", out var result) && result.ValueKind == JsonValueKind.Object ? result : JsonSerializer.SerializeToElement(new { });
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            throw new PlatformException("OBS does not answer", ex);
        }
        catch (Exception ex) when (ex is WebSocketException or ObjectDisposedException or InvalidOperationException)
        {
            End();
            throw new ObsException(ObsProblem.NotRunning);
        }
        finally
        {
            _waiting.TryRemove(id, out _);
        }
    }

    public async Task CloseAsync()
    {
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            if (!_ended && _socket.State == WebSocketState.Open)
            {
                await _socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, limit.Token);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException or InvalidOperationException)
        {
            // Closed by the other side first.
        }

        Dispose();
    }

    public void Dispose()
    {
        End();
        _socket.Dispose();
    }

    /// <summary>
    /// base64(sha256(base64(sha256(password + salt)) + challenge)), as the protocol has it: the password itself is never sent.
    /// </summary>
    internal static string Answer(string password, string salt, string challenge)
    {
        static string Hash(string text) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
        return Hash(Hash(password + salt) + challenge);
    }

    private async Task ConnectAsync(ObsAccess access, Func<bool> isRunning, CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(Patience);
        try
        {
            // The address, not "localhost": with that Windows would try IPv6 first and take twice as long to say no.
            await _socket.ConnectAsync(new Uri($"ws://127.0.0.1:{access.Port}"), limit.Token);
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            throw new ObsException(
                ex is WebSocketException && !IsRefused(ex) ? ObsProblem.NotObs
                : isRunning() ? ObsProblem.ServerOff
                : ObsProblem.NotRunning);
        }

        limit.CancelAfter(Patience);
        try
        {
            if (await ReceiveAsync(limit.Token) is not { } hello || Op(hello, out var greeting) != Hello)
            {
                throw new ObsException(ObsProblem.NotObs);
            }

            var identify = new JsonObject { ["rpcVersion"] = 1, ["eventSubscriptions"] = Events };
            if (greeting.TryGetProperty("authentication", out var asked))
            {
                identify["authentication"] = Answer(
                    access.Password ?? throw new ObsException(ObsProblem.NeedsPassword),
                    asked.GetProperty("salt").GetString()!,
                    asked.GetProperty("challenge").GetString()!);
            }

            await SendAsync(Identify, identify, limit.Token);
            var answer = await ReceiveAsync(limit.Token);
            if (answer is null || Op(answer.Value, out _) != Identified)
            {
                throw new ObsException((int?)_socket.CloseStatus == CloseWrongPassword ? ObsProblem.WrongPassword : ObsProblem.NotObs);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or JsonException or KeyNotFoundException or InvalidOperationException
            || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new ObsException(ObsProblem.NotObs);
        }
    }

    private static bool IsRefused(Exception ex)
    {
        for (var inner = ex.InnerException; inner is not null; inner = inner.InnerException)
        {
            if (inner is SocketException { SocketErrorCode: SocketError.ConnectionRefused })
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>Takes answers and events until the connection ends.</summary>
    private async Task ReadAsync()
    {
        try
        {
            while (!_ended && await ReceiveAsync(CancellationToken.None) is { } message)
            {
                switch (Op(message, out var data))
                {
                    case Response when data.TryGetProperty("requestId", out var id) && _waiting.TryGetValue(id.GetString() ?? "", out var waiting):
                        waiting.TrySetResult(data);
                        break;
                    case Event when data.TryGetProperty("eventType", out var type):
                        Handle(type.GetString());
                        break;
                }
            }

            EndedByUser = (int?)_socket.CloseStatus == CloseEndedByUser;
        }
        catch (Exception ex) when (ex is WebSocketException or JsonException or KeyNotFoundException or InvalidOperationException or ObjectDisposedException or OperationCanceledException)
        {
            // OBS closed or crashed, or this side let go.
        }

        End();
    }

    private void Handle(string? type)
    {
        switch (type)
        {
            case "CurrentSceneCollectionChanging":
                Interlocked.Exchange(ref _changingSince, Math.Max(1, _time.GetTimestamp()));
                break;
            case "CurrentSceneCollectionChanged":
                Interlocked.Increment(ref _inputsVersion);
                Interlocked.Exchange(ref _changingSince, 0);
                break;
            case "InputCreated" or "InputRemoved" or "InputNameChanged" or "InputMuteStateChanged":
                Interlocked.Increment(ref _inputsVersion);
                break;
            case "ExitStarted":
                End();
                break;
        }
    }

    private void End()
    {
        _ended = true;
        foreach (var waiting in _waiting.Values)
        {
            waiting.TrySetException(new ObsException(ObsProblem.NotRunning));
        }

        _socket.Abort();
    }

    private static int Op(JsonElement message, out JsonElement data)
    {
        data = message.GetProperty("d");
        return message.GetProperty("op").GetInt32();
    }

    private async Task SendAsync(int op, JsonObject data, CancellationToken cancellationToken)
    {
        var bytes = Encoding.UTF8.GetBytes(new JsonObject { ["op"] = op, ["d"] = data }.ToJsonString());
        await _sending.WaitAsync(cancellationToken);
        try
        {
            await _socket.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, cancellationToken);
        }
        finally
        {
            _sending.Release();
        }
    }

    /// <summary>The next message; null when the other side closed.</summary>
    private async Task<JsonElement?> ReceiveAsync(CancellationToken cancellationToken)
    {
        var buffer = new byte[16 * 1024];
        using var message = new MemoryStream();
        while (true)
        {
            var part = await _socket.ReceiveAsync(buffer, cancellationToken);
            if (part.MessageType == WebSocketMessageType.Close)
            {
                return null;
            }

            message.Write(buffer, 0, part.Count);
            if (message.Length > MaxMessageBytes)
            {
                throw new InvalidOperationException("The message is too long.");
            }

            if (part.EndOfMessage)
            {
                using var document = JsonDocument.Parse(message.GetBuffer().AsMemory(0, (int)message.Length));
                return document.RootElement.Clone();
            }
        }
    }
}
