using System.Net;
using System.Text.Json;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// A service on the internet that answers in JSON. Every way it can fail comes out as the source's own
/// <see cref="OnlineException"/> with words for the user, except the caller's own cancellation.
/// </summary>
internal sealed class WebService : IDisposable
{
    private const int MaxResponseBytes = 1024 * 1024;

    private readonly string _name;
    private readonly string _reason;
    private readonly Func<string, Exception?, OnlineException> _problem;
    private readonly HttpClient _http;

    /// <param name="name">As the messages call it: "Open-Meteo".</param>
    /// <param name="reason">The property of an error's answer that says what is wrong.</param>
    /// <param name="problem">Makes the source's exception.</param>
    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">10 seconds when left out.</param>
    /// <param name="userAgent">For a service that refuses requests without one.</param>
    public WebService(string name, string reason, Func<string, Exception?, OnlineException> problem,
        HttpMessageHandler? handler = null, TimeSpan? timeout = null, string? userAgent = null)
    {
        _name = name;
        _reason = reason;
        _problem = problem;
        _http = new HttpClient(handler ?? new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
            // A server that runs for weeks notices when the service moves to another address.
            PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        })
        {
            Timeout = timeout ?? TimeSpan.FromSeconds(10),
            MaxResponseContentBufferSize = MaxResponseBytes,
        };
        if (userAgent is not null)
        {
            _http.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
        }
    }

    public void Dispose() => _http.Dispose();

    /// <param name="read">Makes the result of the answer; what it throws at an unexpected one is handled here.</param>
    public async Task<T> AskAsync<T>(string url, Func<JsonElement, T> read, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await _http.GetAsync(url, cancellationToken);
            var body = await response.Content.ReadAsByteArrayAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                throw _problem(response.StatusCode == HttpStatusCode.TooManyRequests
                    ? $"{_name} got too many requests from this network."
                    : $"{_name} answered with an error ({(int)response.StatusCode}{Reason(body)}).", null);
            }

            using var json = JsonDocument.Parse(body);
            return read(json.RootElement);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            throw _problem($"{_name} did not answer in time.", ex);
        }
        catch (HttpRequestException ex)
        {
            throw _problem($"{_name} can't be reached: {ex.Message.TrimEnd('.')}.", ex);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException or ArgumentOutOfRangeException)
        {
            throw _problem($"{_name}'s answer is not what DeskDash expects.", ex);
        }
    }

    /// <summary>": Latitude must be in range..." from { "error": true, "reason": "..." }; "" when it says none.</summary>
    private string Reason(byte[] body)
    {
        try
        {
            using var json = JsonDocument.Parse(body);
            return JsonParts.Text(json.RootElement, _reason) is { } reason ? $": {reason.TrimEnd('.')}" : "";
        }
        catch (JsonException)
        {
            return "";
        }
    }
}
