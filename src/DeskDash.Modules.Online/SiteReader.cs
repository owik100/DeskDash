using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Reads files from any site the user named (feeds, calendars) and remembers what became of each: a site that says when
/// the file changed is asked only whether it did since. The site gets nothing but the request.
/// </summary>
/// <typeparam name="T">What a file is turned into.</typeparam>
/// <param name="failure">Makes the exception every failure comes out as. The messages name the host only: an address can be a secret.</param>
internal sealed class SiteReader<T>(string accept, int maxBytes, Func<string, Exception?, OnlineException> failure, HttpMessageHandler? handler, TimeSpan? timeout) : IDisposable
    where T : class
{
    /// <summary>Files whose last answer is remembered; past it all are forgotten and read whole once more.</summary>
    private const int MaxRemembered = 100;

    private readonly HttpClient _http = Client(accept, maxBytes, handler, timeout);
    private readonly ConcurrentDictionary<Uri, Remembered> _remembered = new();

    private sealed record Remembered(EntityTagHeaderValue? Tag, DateTimeOffset? Modified, T Value);

    /// <param name="Address">After redirects: links in a file are relative to where it was found.</param>
    /// <param name="Body">Null when the file did not change since the last time.</param>
    internal sealed record Answer(Uri Address, byte[]? Body, string? MediaType, EntityTagHeaderValue? Tag, DateTimeOffset? Modified);

    public void Dispose() => _http.Dispose();

    /// <summary>The file at the address, or what it was the last time when it did not change.</summary>
    public async Task<T> GetAsync(Uri address, Func<Answer, T> read, CancellationToken cancellationToken)
    {
        var last = _remembered.GetValueOrDefault(address);
        var answer = await AskAsync(address, last, cancellationToken);
        return answer.Body is null && last is not null ? last.Value : Remember(address, answer, read(answer));
    }

    /// <summary>The whole file, whether it changed or not.</summary>
    public Task<Answer> AskAsync(Uri address, CancellationToken cancellationToken) => AskAsync(address, null, cancellationToken);

    public T Remember(Uri address, Answer answer, T value)
    {
        if (_remembered.Count >= MaxRemembered)
        {
            _remembered.Clear();
        }

        _remembered[address] = new(answer.Tag, answer.Modified, value);
        return value;
    }

    private static HttpClient Client(string accept, int maxBytes, HttpMessageHandler? handler, TimeSpan? timeout)
    {
        var http = new HttpClient(handler ?? new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        })
        {
            Timeout = timeout ?? TimeSpan.FromSeconds(15),
            MaxResponseContentBufferSize = maxBytes,
        };
        // Many sites refuse a request that names no program.
        http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; FeedReader)");
        http.DefaultRequestHeaders.Accept.ParseAdd(accept);
        return http;
    }

    /// <summary>Every way it can fail comes out as the reader's own exception, except the caller's own cancellation.</summary>
    private async Task<Answer> AskAsync(Uri address, Remembered? last, CancellationToken cancellationToken)
    {
        var host = address.Host;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, address);
            if (last?.Tag is { } tag)
            {
                request.Headers.IfNoneMatch.Add(tag);
            }

            request.Headers.IfModifiedSince = last?.Modified;
            using var response = await _http.SendAsync(request, cancellationToken);
            var unchanged = response.StatusCode == HttpStatusCode.NotModified;
            if (!response.IsSuccessStatusCode && !unchanged)
            {
                throw failure(response.StatusCode switch
                {
                    HttpStatusCode.TooManyRequests => $"{host} got too many requests from this network.",
                    HttpStatusCode.NotFound or HttpStatusCode.Gone => $"{host} has nothing at this address ({(int)response.StatusCode}).",
                    HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => $"{host} does not let DeskDash read this address ({(int)response.StatusCode}).",
                    _ => $"{host} answered with an error ({(int)response.StatusCode}).",
                }, null);
            }

            return new(
                response.RequestMessage?.RequestUri ?? address,
                unchanged ? null : await response.Content.ReadAsByteArrayAsync(cancellationToken),
                response.Content.Headers.ContentType?.MediaType,
                response.Headers.ETag,
                response.Content.Headers.LastModified);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            throw failure($"{host} did not answer in time.", ex);
        }
        catch (HttpRequestException ex)
        {
            throw failure(ex.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded
                ? $"The answer of {host} is larger than {maxBytes / 1024 / 1024} MB."
                : $"{host} can't be reached: {ex.Message.TrimEnd('.')}.", ex);
        }
    }
}
