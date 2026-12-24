using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>RSS (0.9x, 1.0, 2.0) and Atom, as sites really write them: HTML in titles, items without a title or a date.</summary>
internal static partial class FeedParser
{
    public const int MaxItems = 30;
    public const int MaxTitle = 300;

    private static readonly XmlReaderSettings Settings = new()
    {
        // Nothing the file names is fetched, and no entity of its own is expanded.
        DtdProcessing = DtdProcessing.Ignore,
        XmlResolver = null,
        CheckCharacters = false,
    };

    /// <summary>Zones by name, which mail dates allow and .NET does not read.</summary>
    private static readonly Dictionary<string, string> Zones = new(StringComparer.OrdinalIgnoreCase)
    {
        ["UT"] = "+0000", ["UTC"] = "+0000", ["Z"] = "+0000", ["CET"] = "+0100", ["CEST"] = "+0200", ["BST"] = "+0100",
        ["EST"] = "-0500", ["EDT"] = "-0400", ["CST"] = "-0600", ["CDT"] = "-0500",
        ["MST"] = "-0700", ["MDT"] = "-0600", ["PST"] = "-0800", ["PDT"] = "-0700",
    };

    /// <param name="address">Where it was read from: links can be relative to it.</param>
    /// <exception cref="XmlException">Not XML.</exception>
    /// <exception cref="InvalidDataException">XML, but no feed.</exception>
    public static FeedReport Parse(byte[] body, Uri address)
    {
        // Some sites have empty lines before the XML declaration, which must come first.
        var start = 0;
        while (start < body.Length && body[start] is (byte)' ' or (byte)'\n' or (byte)'\r' or (byte)'\t')
        {
            start++;
        }

        using var stream = new MemoryStream(body, start, body.Length - start);
        using var reader = XmlReader.Create(stream, Settings);
        var root = XDocument.Load(reader).Root!;
        var (feed, entries) = root.Name.LocalName switch
        {
            "rss" when Child(root, "channel") is { } channel => (channel, Children(channel, "item")),
            "RDF" when root.Elements().FirstOrDefault(e => e.Name.LocalName == "channel") is { } channel =>
                (channel, root.Elements().Where(e => e.Name.LocalName == "item")),
            "feed" => (root, Children(root, "entry")),
            _ => throw new InvalidDataException($"<{root.Name.LocalName}> is no feed."),
        };

        var items = entries.Select(e => Item(e, address)).OfType<FeedItem>().ToList();
        // Most feeds have the newest first; one that begins with the oldest would never show its news.
        if (items.All(i => i.At is not null))
        {
            items = [.. items.OrderByDescending(i => i.At)];
        }

        var title = Text(Child(feed, "title"));
        return new FeedReport(title.Length > 0 ? title : address.Host, items.Count > MaxItems ? items[..MaxItems] : items);
    }

    public static bool IsWeb(Uri address) => address.Scheme == Uri.UriSchemeHttp || address.Scheme == Uri.UriSchemeHttps;

    private static FeedItem? Item(XElement entry, Uri address)
    {
        var title = Text(Child(entry, "title"));
        if (title.Length == 0)
        {
            // Posts of social networks (Mastodon) have only a text.
            title = Plain(AnyTag().Replace((Child(entry, "description") ?? Child(entry, "summary") ?? Child(entry, "content"))?.Value ?? "", " "));
        }

        return title.Length == 0 ? null : new FeedItem(title, Link(entry, address), Date(entry));
    }

    /// <summary>In the namespace of its parent: an item also has a media:title, which names a picture.</summary>
    private static XElement? Child(XElement parent, string name) => parent.Element(parent.Name.Namespace + name);

    private static IEnumerable<XElement> Children(XElement parent, string name) => parent.Elements(parent.Name.Namespace + name);

    /// <summary>
    /// A title as plain text. RSS does not say whether it holds HTML, so only the tags titles really have are taken out:
    /// "List&lt;T&gt;" stays. Atom says it: in its plain text nothing is a tag.
    /// </summary>
    private static string Text(XElement? element)
    {
        if (element is null)
        {
            return "";
        }

        var atomText = element.Name.NamespaceName == "http://www.w3.org/2005/Atom" && (string?)element.Attribute("type") is not "html";
        return atomText ? Clean(element.Value) : Plain(TitleTag().Replace(element.Value, ""));
    }

    private static string Plain(string html) => Clean(WebUtility.HtmlDecode(html));

    private static string Clean(string text)
    {
        var line = Spaces().Replace(text, " ").Trim();
        if (line.Length <= MaxTitle)
        {
            return line;
        }

        // Not between the two halves of an emoji.
        var end = char.IsHighSurrogate(line[MaxTitle - 2]) ? MaxTitle - 2 : MaxTitle - 1;
        return line[..end].TrimEnd() + "…";
    }

    private static Uri? Link(XElement entry, Uri address)
    {
        var links = Children(entry, "link").ToList();
        // Atom: <link rel="alternate" href="..."/>, where no rel means the same; RSS: <link>...</link>.
        var written = links.FirstOrDefault(l => l.Attribute("href") is not null && (string?)l.Attribute("rel") is null or "alternate")?.Attribute("href")?.Value
            ?? links.Select(l => l.Value).FirstOrDefault(l => l.Trim().Length > 0)
            ?? (Child(entry, "guid") is { } guid && (string?)guid.Attribute("isPermaLink") != "false" && guid.Value.Contains("://") ? guid.Value : null);
        return written is not null && Uri.TryCreate(address, written.Trim(), out var link) && IsWeb(link) ? link : null;
    }

    private static DateTimeOffset? Date(XElement entry)
    {
        var written = (Child(entry, "pubDate") ?? Child(entry, "published") ?? Child(entry, "updated") ??
            entry.Elements().FirstOrDefault(e => e.Name.LocalName == "date"))?.Value.Trim();
        if (written is null)
        {
            return null;
        }

        var space = written.LastIndexOf(' ');
        if (space > 0 && Zones.TryGetValue(written[(space + 1)..], out var offset))
        {
            written = $"{written[..space]} {offset}";
        }

        return DateTimeOffset.TryParse(written, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at.ToUniversalTime() : null;
    }

    [GeneratedRegex(@"</?(a|abbr|b|big|br|cite|code|em|font|i|img|mark|p|q|s|small|span|strong|sub|sup|u|wbr)(\s[^>]*)?/?>", RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex TitleTag();

    [GeneratedRegex(@"<[^>]*>")]
    private static partial Regex AnyTag();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
