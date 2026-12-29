using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using static DeskDash.Modules.Online.JsonParts;

namespace DeskDash.Modules.Online;

/// <summary>One session of the user.</summary>
/// <param name="Info">As OpenCode describes it, without what was said in it.</param>
/// <param name="Working">Its agent, or a helper of it, runs now; also while it waits for the user.</param>
/// <param name="Forms">The questions it waits with, also those of its helpers.</param>
/// <param name="Permissions">What it, or a helper of it, waits to be allowed.</param>
public sealed record OpenCodeSession(JsonElement Info, bool Working, IReadOnlyList<JsonElement> Forms, IReadOnlyList<OpenCodePermission> Permissions);

/// <param name="Request">As OpenCode describes it; of a command only its parts, without what joins them.</param>
/// <param name="Tool">The tool that needs it, with all it was given; null when OpenCode does not say.</param>
public sealed record OpenCodePermission(JsonElement Request, JsonElement? Tool);

/// <summary>
/// The server OpenCode keeps in the background for its own windows. It is only asked, never started. Where it listens, and
/// the password for programs on this computer, are in a file OpenCode writes for them; the password is read for each
/// question, sent only to that server and kept nowhere.
/// </summary>
public sealed class OpenCodeServer : IDisposable
{
    /// <summary>The wait after a failure: each may take seconds, which the sessions of other programs wait too.</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);

    /// <summary>The list of sessions and the questions are both read every second: once for the two.</summary>
    private static readonly TimeSpan FreshFor = TimeSpan.FromMilliseconds(900);
    private static readonly TimeSpan AnswerWithin = TimeSpan.FromSeconds(3);

    /// <summary>A window is older than this; OpenCode runs for a moment also when it is asked for the limits of the plan.</summary>
    private static readonly TimeSpan WindowAge = TimeSpan.FromSeconds(15);

    private const int MostSessions = 50;

    private readonly TimeProvider _time;
    private readonly Func<int, bool> _isOpenCode;
    private readonly Lock _gate = new();
    private readonly HttpClient _http;
    private IReadOnlyList<OpenCodeSession>? _last;
    private AgentSessionsException? _failure;
    private DateTimeOffset? _askedAt;

    /// <summary>By the ids of the permissions: they do not change while they wait.</summary>
    private Dictionary<string, OpenCodePermission> _permissions = [];

    public OpenCodeServer(TimeProvider time)
        : this(time, StateFolder(), IsOpenCode)
    {
    }

    /// <param name="folder">Where OpenCode writes the file about its server; it may not exist.</param>
    /// <param name="isOpenCode">Whether the process with this id is OpenCode: the file stays when it ends.</param>
    /// <param name="answerWithin">How long each answer may take; a test on a busy computer gives it more.</param>
    public OpenCodeServer(TimeProvider time, string folder, Func<int, bool> isOpenCode, TimeSpan? answerWithin = null)
    {
        _http = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false }) { Timeout = answerWithin ?? AnswerWithin };
        _time = time;
        _isOpenCode = isOpenCode;
        Folder = folder;
    }

    public string Folder { get; }

    /// <summary>The sessions used last, and every one at work; null when the server does not run.</summary>
    /// <exception cref="AgentSessionsException">It gave no answer.</exception>
    public IReadOnlyList<OpenCodeSession>? Sessions()
    {
        lock (_gate)
        {
            var now = _time.GetUtcNow();
            if (_askedAt is { } at && (now - at).Duration() < (_failure is null ? FreshFor : RetryAfter))
            {
                return _failure is null ? _last : throw _failure;
            }

            _askedAt = now;
            _failure = null;
            try
            {
                return _last = Registered() is { } server ? Task.Run(() => SessionsAsync(server)).GetAwaiter().GetResult() : null;
            }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException or IOException)
            {
                throw _failure = new AgentSessionsException(ex is OperationCanceledException ? "OpenCode did not answer in time." : $"OpenCode gave no usable answer ({ex.Message}).", ex);
            }
        }
    }

    /// <param name="answer">By the keys of the form's fields.</param>
    /// <exception cref="AgentSessionsException">It did not take the answer.</exception>
    public AgentAnswerResult Reply(string sessionId, string formId, IReadOnlyDictionary<string, object> answer) =>
        Send($"api/session/{Uri.EscapeDataString(sessionId)}/form/{Uri.EscapeDataString(formId)}/reply", new { answer });

    /// <summary>Allows it this once, or says no as its own window does.</summary>
    /// <exception cref="AgentSessionsException">It did not take the answer.</exception>
    public AgentAnswerResult Decide(string sessionId, string permissionId, bool allow) =>
        Send($"api/session/{Uri.EscapeDataString(sessionId)}/permission/{Uri.EscapeDataString(permissionId)}/reply", new { decision = allow ? "once" : "reject" });

    private AgentAnswerResult Send(string path, object body)
    {
        try
        {
            if (Registered() is not { } server)
            {
                return AgentAnswerResult.Gone;
            }

            var status = Task.Run(async () =>
            {
                using var request = Request(server, HttpMethod.Post, path);
                request.Content = JsonContent.Create(body);
                using var response = await _http.SendAsync(request).ConfigureAwait(false);
                return response.StatusCode;
            }).GetAwaiter().GetResult();
            lock (_gate)
            {
                // What was read before the answer still has the question.
                _askedAt = null;
            }

            return status switch
            {
                HttpStatusCode.OK or HttpStatusCode.NoContent => AgentAnswerResult.Taken,
                HttpStatusCode.NotFound or HttpStatusCode.Conflict => AgentAnswerResult.Gone,
                _ => throw new AgentSessionsException($"OpenCode did not take the answer ({(int)status})."),
            };
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException)
        {
            throw new AgentSessionsException("OpenCode did not take the answer.", ex);
        }
    }

    public void Dispose() => _http.Dispose();

    /// <summary>Whether OpenCode is open in any window, besides its server.</summary>
    public bool HasWindow()
    {
        var server = Registered()?.Pid;
        return AnyProcess("opencode", p => p.Id != server && DateTime.Now - p.StartTime > WindowAge);
    }

    private async Task<IReadOnlyList<OpenCodeSession>> SessionsAsync(Registration server)
    {
        var active = Object(await GetAsync(server, "api/session/active").ConfigureAwait(false) ?? default, "data") is { } running
            ? running.EnumerateObject().Select(p => p.Name).ToList()
            : throw new JsonException("no list of active sessions; another version of OpenCode may be needed");
        var listed = await GetAsync(server, $"api/session?limit={MostSessions}&order=desc&parentID=null&archived=false").ConfigureAwait(false);
        var sessions = new Dictionary<string, JsonElement>();
        foreach (var session in Data(listed))
        {
            if (Text(session, "id") is { } id)
            {
                sessions[id] = session;
            }
        }

        var order = sessions.Keys.ToList();
        var working = new HashSet<string>();
        var forms = new Dictionary<string, List<JsonElement>>();
        var permissions = new Dictionary<string, List<OpenCodePermission>>();
        var asking = new Dictionary<string, OpenCodePermission>();
        foreach (var id in active)
        {
            if (await RootOfAsync(server, id, sessions).ConfigureAwait(false) is not { } root)
            {
                continue;
            }

            if (!order.Contains(root))
            {
                order.Add(root);
            }

            working.Add(root);
            var own = $"api/session/{Uri.EscapeDataString(id)}";
            if (!forms.TryGetValue(root, out var asked))
            {
                forms[root] = asked = [];
            }

            asked.AddRange(Data(await GetAsync(server, $"{own}/form").ConfigureAwait(false)));
            foreach (var request in Data(await GetAsync(server, $"{own}/permission").ConfigureAwait(false)))
            {
                var key = Text(request, "id") ?? "";
                if (!_permissions.TryGetValue(key, out var permission))
                {
                    permission = new OpenCodePermission(request, await ToolOfAsync(server, own, request).ConfigureAwait(false));
                }

                asking[key] = permission;
                if (!permissions.TryGetValue(root, out var needed))
                {
                    permissions[root] = needed = [];
                }

                needed.Add(permission);
            }
        }

        _permissions = asking;

        return [.. order.Select(id => new OpenCodeSession(sessions[id], working.Contains(id), forms.GetValueOrDefault(id) ?? [], permissions.GetValueOrDefault(id) ?? []))];
    }

    private async Task<JsonElement?> ToolOfAsync(Registration server, string session, JsonElement request)
    {
        if (Object(request, "source") is not { } source || Text(source, "messageID") is not { } message || Text(source, "id") is not { } id
            || Object(await GetAsync(server, $"{session}/message/{Uri.EscapeDataString(message)}").ConfigureAwait(false) ?? default, "data") is not { } said
            || !said.TryGetProperty("content", out var parts) || parts.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        return parts.EnumerateArray().Where(p => Text(p, "type") == "tool" && Text(p, "id") == id).Select(p => (JsonElement?)p).FirstOrDefault();
    }

    /// <summary>The session of the user a helper works for; itself when it is one. Null when it is gone meanwhile.</summary>
    private async Task<string?> RootOfAsync(Registration server, string id, Dictionary<string, JsonElement> known)
    {
        // Helpers of helpers of helpers: enough, and no circle can hold it up.
        for (var step = 0; step < 5; step++)
        {
            if (!known.TryGetValue(id, out var session))
            {
                if (Object(await GetAsync(server, $"api/session/{Uri.EscapeDataString(id)}").ConfigureAwait(false) ?? default, "data") is not { } found)
                {
                    return null;
                }

                known[id] = session = found;
            }

            if (Text(session, "parentID") is not { } parent)
            {
                return id;
            }

            id = parent;
        }

        return null;
    }

    /// <summary>Null for what is not there any more.</summary>
    private async Task<JsonElement?> GetAsync(Registration server, string path)
    {
        using var request = Request(server, HttpMethod.Get, path);
        using var response = await _http.SendAsync(request).ConfigureAwait(false);
        if (response.StatusCode == HttpStatusCode.NotFound && path.StartsWith("api/session/", StringComparison.Ordinal) && path != "api/session/active")
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>().ConfigureAwait(false);
    }

    private static IEnumerable<JsonElement> Data(JsonElement? answer) =>
        answer is { ValueKind: JsonValueKind.Object } found && found.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array ? data.EnumerateArray() : [];

    private static HttpRequestMessage Request(Registration server, HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, new Uri(server.Address, path));
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"opencode:{server.Password}")));
        return request;
    }

    /// <summary>Where the server listens; null when it does not run, or not on this computer.</summary>
    private Registration? Registered()
    {
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(Folder, "service.json")));
            var file = document.RootElement;
            // The password goes only to OpenCode itself: another program may have its port by now.
            return Uri.TryCreate(Text(file, "url"), UriKind.Absolute, out var address) && address.Scheme == Uri.UriSchemeHttp && address.IsLoopback
                && Number(file, "pid") is { } pid and > 0 and < int.MaxValue && _isOpenCode((int)pid)
                    ? new Registration(new Uri(address.GetLeftPart(UriPartial.Authority)), Text(file, "password") ?? "", (int)pid)
                    : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    /// <summary>%USERPROFILE%\.local\state\opencode, unless XDG_STATE_HOME says otherwise.</summary>
    private static string StateFolder() => Path.Combine(
        Environment.GetEnvironmentVariable("XDG_STATE_HOME") is { Length: > 0 } state ? state : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local", "state"),
        "opencode");

    private static bool IsOpenCode(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return process.ProcessName.StartsWith("opencode", StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or Win32Exception)
        {
            return false;
        }
    }

    private static bool AnyProcess(string name, Func<Process, bool> fits)
    {
        var running = Process.GetProcessesByName(name);
        try
        {
            return running.Any(p =>
            {
                try
                {
                    return fits(p);
                }
                catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or NotSupportedException)
                {
                    // Of another user, or just ended.
                    return false;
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

    private sealed record Registration(Uri Address, string Password, int Pid);
}
