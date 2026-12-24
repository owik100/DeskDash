using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>
/// Reads feeds from their own sites. A site that says when its feed changed is asked only whether it did since, so an
/// unchanged feed is not sent again. The site gets nothing but the request.
/// </summary>
public sealed partial class FeedReader : IFeedSource, IDisposable
{
    /// <summary>Feeds with whole articles are long; the ones of podcasts go into megabytes.</summary>
    private const int MaxResponseBytes = 5 * 1024 * 1024;

    /// <summary>Feeds whose last answer is remembered; past it all are forgotten and read whole once more.</summary>
    private const int MaxRemembered = 100;

    private readonly HttpClient _http;
    private readonly ConcurrentDictionary<Uri, Remembered> _remembered = new();

    private sealed record Remembered(EntityTagHeaderValue? Tag, DateTimeOffset? Modified, FeedReport Report);

    /// <param name="Address">After redirects: the links of a feed are relative to where it was found.</param>
    /// <param name="Body">Null when the feed did not change since the last time.</param>
    private sealed record Answer(Uri Address, byte[]? Body, string? MediaType, EntityTagHeaderValue? Tag, DateTimeOffset? Modified);

    static FeedReader()
    {
        // Older feeds come in the encodings of Windows (windows-1250), which .NET does not know by itself.
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 15 seconds when left out.</param>
    public FeedReader(HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _http = new HttpClient(handler ?? new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        })
        {
            Timeout = timeout ?? TimeSpan.FromSeconds(15),
            MaxResponseContentBufferSize = MaxResponseBytes,
        };
        // Many sites refuse a request that names no program.
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; FeedReader)");
        _http.DefaultRequestHeaders.Accept.ParseAdd("application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5");
    }

    public void Dispose() => _http.Dispose();

    public async Task<FeedReport> GetAsync(Uri address, CancellationToken cancellationToken)
    {
        var last = _remembered.GetValueOrDefault(address);
        var answer = await AskAsync(address, last, cancellationToken);
        return answer.Body is null && last is not null ? last.Report : Read(address, answer);
    }

    public async Task<FoundFeed> FindAsync(Uri address, CancellationToken cancellationToken)
    {
        var answer = await AskAsync(address, null, cancellationToken);
        if (IsPage(answer))
        {
            address = FeedOf(answer) ?? throw new FeedException($"{address.Host} is a web page that names no feed. Paste the address of its RSS or Atom feed.");
            answer = await AskAsync(address, null, cancellationToken);
        }

        return new FoundFeed(address, Read(address, answer).Title);
    }

    private FeedReport Read(Uri address, Answer answer)
    {
        FeedReport report;
        try
        {
            report = FeedParser.Parse(answer.Body ?? [], answer.Address);
        }
        catch (Exception ex) when (ex is XmlException or InvalidDataException or ArgumentException or NotSupportedException)
        {
            throw new FeedException($"{address.Host} did not answer with an RSS or Atom feed.", ex);
        }

        if (_remembered.Count >= MaxRemembered)
        {
            _remembered.Clear();
        }

        _remembered[address] = new(answer.Tag, answer.Modified, report);
        return report;
    }

    /// <summary>Every way it can fail comes out as a <see cref="FeedException"/>, except the caller's own cancellation.</summary>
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
                throw new FeedException(response.StatusCode switch
                {
                    HttpStatusCode.TooManyRequests => $"{host} got too many requests from this network.",
                    HttpStatusCode.NotFound or HttpStatusCode.Gone => $"{host} has nothing at this address ({(int)response.StatusCode}).",
                    HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => $"{host} does not let DeskDash read this address ({(int)response.StatusCode}).",
                    _ => $"{host} answered with an error ({(int)response.StatusCode}).",
                });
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
            throw new FeedException($"{host} did not answer in time.", ex);
        }
        catch (HttpRequestException ex)
        {
            throw new FeedException(ex.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded
                ? $"The answer of {host} is larger than {MaxResponseBytes / 1024 / 1024} MB."
                : $"{host} can't be reached: {ex.Message.TrimEnd('.')}.", ex);
        }
    }

    private static bool IsPage(Answer answer) =>
        answer is { MediaType: "text/html" or "application/xhtml+xml", Body: { } body } &&
        !FeedStart().IsMatch(Encoding.UTF8.GetString(body, 0, Math.Min(body.Length, 1000)));

    /// <summary>The first feed in the page's &lt;link rel="alternate" type="application/rss+xml" href="..."&gt;.</summary>
    private static Uri? FeedOf(Answer page)
    {
        foreach (Match link in LinkTag().Matches(Encoding.UTF8.GetString(page.Body!)))
        {
            if (FeedType().IsMatch(link.Value) && Href().Match(link.Value) is { Success: true } href &&
                Uri.TryCreate(page.Address, WebUtility.HtmlDecode(href.Groups["url"].Value.Trim()), out var found) && FeedParser.IsWeb(found))
            {
                return found;
            }
        }

        return null;
    }

    /// <summary>A feed that calls itself a page in its headers.</summary>
    [GeneratedRegex(@"<(rss|feed|rdf:RDF)[\s>]", RegexOptions.ExplicitCapture)]
    private static partial Regex FeedStart();

    [GeneratedRegex(@"<link\s[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex LinkTag();

    [GeneratedRegex(@"type\s*=\s*[""']?application/(rss|atom)\+xml", RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex FeedType();

    [GeneratedRegex(@"href\s*=\s*(""(?<url>[^""]*)""|'(?<url>[^']*)'|(?<url>[^\s>]+))", RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex Href();
}
