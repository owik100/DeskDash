using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>Reads feeds from their own sites.</summary>
public sealed partial class FeedReader : IFeedSource, IDisposable
{
    /// <summary>Feeds with whole articles are long; the ones of podcasts go into megabytes.</summary>
    private const int MaxResponseBytes = 5 * 1024 * 1024;

    private readonly SiteReader<FeedReport> _sites;

    static FeedReader()
    {
        // Older feeds come in the encodings of Windows (windows-1250), which .NET does not know by itself.
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 15 seconds when left out.</param>
    public FeedReader(HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _sites = new SiteReader<FeedReport>(
            "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5",
            MaxResponseBytes,
            (message, inner) => new FeedException(message, inner),
            handler,
            timeout);
    }

    public void Dispose() => _sites.Dispose();

    public Task<FeedReport> GetAsync(Uri address, CancellationToken cancellationToken) =>
        _sites.GetAsync(address, answer => Read(address, answer), cancellationToken);

    public async Task<FoundFeed> FindAsync(Uri address, CancellationToken cancellationToken)
    {
        var answer = await _sites.AskAsync(address, cancellationToken);
        if (IsPage(answer))
        {
            address = FeedOf(answer) ?? throw new FeedException($"{address.Host} is a web page that names no feed. Paste the address of its RSS or Atom feed.");
            answer = await _sites.AskAsync(address, cancellationToken);
        }

        return new FoundFeed(address, _sites.Remember(address, answer, Read(address, answer)).Title);
    }

    private static FeedReport Read(Uri address, SiteReader<FeedReport>.Answer answer)
    {
        try
        {
            return FeedParser.Parse(answer.Body ?? [], answer.Address);
        }
        catch (Exception ex) when (ex is XmlException or InvalidDataException or ArgumentException or NotSupportedException)
        {
            throw new FeedException($"{address.Host} did not answer with an RSS or Atom feed.", ex);
        }
    }

    private static bool IsPage(SiteReader<FeedReport>.Answer answer) =>
        answer is { MediaType: "text/html" or "application/xhtml+xml", Body: { } body } &&
        !FeedStart().IsMatch(Encoding.UTF8.GetString(body, 0, Math.Min(body.Length, 1000)));

    /// <summary>The first feed in the page's &lt;link rel="alternate" type="application/rss+xml" href="..."&gt;.</summary>
    private static Uri? FeedOf(SiteReader<FeedReport>.Answer page)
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
