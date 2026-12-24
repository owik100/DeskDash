using System.Net;
using System.Net.Http.Headers;
using System.Text;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>Feeds as real sites wrote them on 2026-12-24, shortened; nothing here goes to the internet.</summary>
    public class FeedReaderTests
    {
        private static readonly Uri Address = new("https://news.example.com/feeds/all.xml");

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private sealed class Site(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
        {
            public List<HttpRequestMessage> Asked { get; } = [];

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Asked.Add(request);
                return Task.FromResult(answer(request));
            }
        }

        private static HttpResponseMessage Answer(string body, string type = "application/xml", HttpStatusCode status = HttpStatusCode.OK) =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, type) };

        private static async Task<FeedReport> Read(string body) => await new FeedReader(new Site(_ => Answer(body))).GetAsync(Address, Ct);

        private static Task<FeedReport> Rss(string items) => Read($"""
            <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>News</title>{items}</channel></rss>
            """);

        [Fact]
        public async Task Rss_IsRead_WithTheNewestFirst()
        {
            var report = await Read("""

                <?xml version="1.0" encoding="UTF-8"?>
                <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
                  <atom:link href="https://news.example.com/feeds/all.xml" rel="self" />
                  <title><![CDATA[Example  News]]></title><link>https://news.example.com/</link>
                  <item><media:title>A picture</media:title><title>&quot;Rozwód stulecia&quot; dobiegł końca</title>
                    <link>https://news.example.com/2?at_medium=RSS&amp;x=1</link><pubDate>Thu, 24 Dec 2026 14:25:39 GMT</pubDate></item>
                  <item><title><![CDATA[Ukraine &amp; allies]]></title><guid isPermaLink="true">https://news.example.com/3</guid><pubDate>Thu, 24 Dec 2026 16:31:10 +0100</pubDate></item>
                </channel></rss>
                """);

            report.Title.Should().Be("Example News");
            report.Items.Should().Equal(
                new FeedItem("Ukraine & allies", new Uri("https://news.example.com/3"), new DateTimeOffset(2026, 12, 24, 15, 31, 10, TimeSpan.Zero)),
                new FeedItem("\"Rozwód stulecia\" dobiegł końca", new Uri("https://news.example.com/2?at_medium=RSS&x=1"), new DateTimeOffset(2026, 12, 24, 14, 25, 39, TimeSpan.Zero)));
        }

        [Fact]
        public async Task Atom_IsRead_WithLinksRelativeToTheFeed()
        {
            var report = await Read("""
                <feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Example</title>
                  <entry><title type="html"><![CDATA[C&oacute; <em>nowego</em>?]]></title><link rel="enclosure" href="https://x.example/a.mp3"/><link rel="alternate" href="/a/1"/>
                    <updated>2026-12-23T09:20:53Z</updated><published>2026-12-22T09:20:53+01:00</published></entry>
                  <entry><title>Vec&lt;b&gt; &amp;amp; friends</title><link href="https://x.example/2"/><updated>2026-12-20T00:00:00Z</updated></entry>
                </feed>
                """);

            report.Items.Should().Equal(
                new FeedItem("Có nowego?", new Uri("https://news.example.com/a/1"), new DateTimeOffset(2026, 12, 22, 8, 20, 53, TimeSpan.Zero)),
                new FeedItem("Vec<b> &amp; friends", new Uri("https://x.example/2"), new DateTimeOffset(2026, 12, 20, 0, 0, 0, TimeSpan.Zero)));
        }

        [Fact]
        public async Task TheOldRss1_HasItsItemsBesideTheChannel()
        {
            var report = await Read("""
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
                  <channel><title>Old</title></channel>
                  <item><title>One</title><link>https://old.example/1</link><dc:date>2026-12-24T10:00:00+00:00</dc:date></item></rdf:RDF>
                """);

            report.Title.Should().Be("Old");
            report.Items.Should().Equal(new FeedItem("One", new Uri("https://old.example/1"), new DateTimeOffset(2026, 12, 24, 10, 0, 0, TimeSpan.Zero)));
        }

        [Theory]
        [InlineData("<title>Using List&lt;T&gt; well</title>", "Using List<T> well")]
        [InlineData("<title>A &lt;b&gt;bold&lt;/b&gt; claim&lt;br/&gt;</title>", "A bold claim")]
        [InlineData("<title>AT&amp;amp;T &amp;#8211; news</title>", "AT&T – news")]
        [InlineData("<title/><description>&lt;p&gt;A post&lt;/p&gt;&lt;p&gt;in two parts&lt;/p&gt;</description>", "A post in two parts")]
        public async Task Titles_ArePlainText(string item, string title) =>
            (await Rss($"<item>{item}</item>")).Items.Single().Title.Should().Be(title);

        [Theory]
        [InlineData("Thu, 24 Dec 2026 08:00:00 EST", 13)]
        [InlineData("Thu, 24 Dec 2026 08:00:00 CET", 7)]
        [InlineData("24 Dec 2026 08:00:00 +0200", 6)]
        [InlineData("2026-12-24 08:00:00", 8)]
        public async Task Dates_AreRead_InTheWaysTheyAreWritten(string date, int hour) =>
            (await Rss($"<item><title>x</title><pubDate>{date}</pubDate></item>")).Items.Single().At.Should().Be(new DateTimeOffset(2026, 12, 24, hour, 0, 0, TimeSpan.Zero));

        [Fact]
        public async Task PartsThatAreMissing_OrUnsafe_AreLeftOut()
        {
            var report = await Rss("""
                <item><title>No date</title><link>javascript:alert(1)</link><pubDate>soon</pubDate></item>
                <item><description> </description></item>
                <item><title>Second</title><guid isPermaLink="false">https://x.example/2</guid><pubDate>Thu, 24 Dec 2026 08:00:00 GMT</pubDate></item>
                """);

            report.Items.Select(i => (i.Title, i.Link)).Should().Equal(("No date", null), ("Second", null));
            (await Rss("")).Items.Should().BeEmpty();
        }

        [Fact]
        public async Task ALongFeed_AndALongTitle_AreCut()
        {
            var report = await Rss(string.Concat(Enumerable.Range(0, 50).Select(i => $"<item><title>{i} {new string('x', 500)}</title></item>")));

            report.Items.Should().HaveCount(30);
            report.Items[0].Title.Should().HaveLength(300).And.StartWith("0 x").And.EndWith("…");
        }

        [Fact]
        public async Task AFeedInTheOldEncodingOfWindows_KeepsItsLetters()
        {
            await Read("<rss><channel/></rss>");
            var body = Encoding.GetEncoding(1250).GetBytes("<?xml version=\"1.0\" encoding=\"windows-1250\"?><rss><channel><title>Zażółć gęślą jaźń</title></channel></rss>");
            var reader = new FeedReader(new Site(_ => new HttpResponseMessage { Content = new ByteArrayContent(body) }));
            (await reader.GetAsync(Address, Ct)).Title.Should().Be("Zażółć gęślą jaźń");
        }

        [Fact]
        public async Task EntitiesOfTheFile_AreNotExpanded()
        {
            var read = () => Read("""<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///c:/windows/win.ini">]><rss><channel><title>&x;</title></channel></rss>""");
            await read.Should().ThrowAsync<FeedException>();
            (await Read("""<!DOCTYPE rss PUBLIC "-//Netscape Communications//DTD RSS 0.91//EN" "http://example.com/rss.dtd"><rss><channel><title>Old</title></channel></rss>""")).Title.Should().Be("Old");
        }

        [Fact]
        public async Task AFeedThatDidNotChange_IsNotSentAgain()
        {
            var modified = new DateTimeOffset(2026, 12, 24, 14, 0, 0, TimeSpan.Zero);
            var site = new Site(request =>
            {
                if (request.Headers.IfNoneMatch.Count > 0)
                {
                    return new HttpResponseMessage(HttpStatusCode.NotModified);
                }

                var answer = Answer("<rss><channel><title>News</title><item><title>One</title></item></channel></rss>");
                answer.Headers.ETag = new EntityTagHeaderValue("\"abc\"", isWeak: true);
                answer.Content.Headers.LastModified = modified;
                return answer;
            });
            var reader = new FeedReader(site);

            var first = await reader.GetAsync(Address, Ct);
            (await reader.GetAsync(Address, Ct)).Should().BeSameAs(first);

            site.Asked[0].Headers.IfModifiedSince.Should().BeNull();
            site.Asked[1].Headers.IfNoneMatch.Single().ToString().Should().Be("W/\"abc\"");
            site.Asked[1].Headers.IfModifiedSince.Should().Be(modified);
            site.Asked[0].Headers.UserAgent.ToString().Should().NotBeEmpty("many sites refuse a request without one").And.NotContain("DeskDash");
        }

        [Fact]
        public async Task OfAWebPage_TheFeedItNamesIsFound()
        {
            var site = new Site(request => request.RequestUri!.AbsolutePath == "/rss/index.xml"
                ? Answer("<rss><channel><title>The Site</title></channel></rss>")
                : Answer("""<!doctype html><html><head><link rel="stylesheet" href="/a.css"><link href='/rss/index.xml?a=1&amp;b=2' title="x" type="application/rss+xml" rel="alternate"/></head></html>""", "text/html"));

            var found = await new FeedReader(site).FindAsync(new Uri("https://site.example/"), Ct);

            found.Should().Be(new FoundFeed(new Uri("https://site.example/rss/index.xml?a=1&b=2"), "The Site"));
        }

        [Fact]
        public async Task AFeedThatCallsItselfAPage_IsAFeed()
        {
            var found = await new FeedReader(new Site(_ => Answer("""<?xml version="1.0"?><rss version="2.0"><channel><title>News</title></channel></rss>""", "text/html"))).FindAsync(Address, Ct);
            found.Should().Be(new FoundFeed(Address, "News"));
        }

        [Fact]
        public async Task WhatIsNoFeed_IsSaidInWords()
        {
            async Task<string> Problem(HttpResponseMessage answer)
            {
                var find = () => new FeedReader(new Site(_ => answer)).FindAsync(Address, Ct);
                return (await find.Should().ThrowAsync<FeedException>()).Which.Message;
            }

            (await Problem(Answer("<html></html>", "text/html"))).Should().Be("news.example.com is a web page that names no feed. Paste the address of its RSS or Atom feed.");
            (await Problem(Answer("{}", "application/json"))).Should().Be("news.example.com did not answer with an RSS or Atom feed.");
            (await Problem(Answer("<svg/>"))).Should().Be("news.example.com did not answer with an RSS or Atom feed.");
            (await Problem(Answer("", status: HttpStatusCode.NotFound))).Should().Be("news.example.com has nothing at this address (404).");
            (await Problem(Answer("", status: HttpStatusCode.Forbidden))).Should().Be("news.example.com does not let DeskDash read this address (403).");
            (await Problem(Answer(new string(' ', 6 * 1024 * 1024)))).Should().Be("The answer of news.example.com is larger than 5 MB.");
        }
    }
}
