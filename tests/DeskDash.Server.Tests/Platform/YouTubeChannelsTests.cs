using System.Net;
using System.Text;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>Answers in the form of the YouTube Data API v3; nothing here goes to the internet.</summary>
    public class YouTubeChannelsTests
    {
        private const string Id = "UCBR8-60-B28hp2BmDPdntcQ";

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private sealed class Api(string answer, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
        {
            public List<HttpRequestMessage> Asked { get; } = [];

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Asked.Add(request);
                return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(answer, Encoding.UTF8, "application/json") });
            }
        }

        private static YouTubeChannels Channels(Api api, string? key = "my-key") => new(() => key, api);

        [Fact]
        public async Task TheNumbers_AreRead_WithTheKeyInAHeaderOnly()
        {
            var api = new Api($$"""
                { "items": [
                  { "id": "{{Id}}", "snippet": { "title": "YouTube" }, "statistics": { "viewCount": "3456789012", "subscriberCount": "45600000", "hiddenSubscriberCount": false, "videoCount": "789" } },
                  { "id": "UChidden", "snippet": { "title": "Quiet" }, "statistics": { "viewCount": "12", "subscriberCount": "0", "hiddenSubscriberCount": true, "videoCount": "1" } } ] }
                """);

            var reports = await Channels(api).GetAsync([Id, "UChidden"], Ct);

            reports.Should().BeEquivalentTo(new Dictionary<string, ChannelReport>
            {
                [Id] = new("YouTube", new Uri($"https://www.youtube.com/channel/{Id}"), 45_600_000, 3_456_789_012, 789),
                ["UChidden"] = new("Quiet", new Uri("https://www.youtube.com/channel/UChidden"), null, 12, 1),
            });
            var request = api.Asked.Should().ContainSingle().Subject;
            request.RequestUri!.Query.Should().Contain($"id={Id}%2CUChidden").And.Contain("part=snippet,statistics").And.NotContain("my-key");
            request.Headers.GetValues("X-Goog-Api-Key").Should().Equal("my-key");
        }

        [Fact]
        public async Task AChannel_IsFoundByItsName_OrIsNotThere()
        {
            var api = new Api($$"""{ "items": [ { "id": "{{Id}}", "snippet": { "title": "YouTube" } } ] }""");
            (await Channels(api).FindAsync("youtube.com/@YouTube", Ct)).Should().Be(new FoundChannel(Id, "YouTube"));
            api.Asked[0].RequestUri!.Query.Should().Contain("forHandle=%40YouTube");

            (await Channels(new Api("{}")).FindAsync("@nobody", Ct)).Should().BeNull();

            var notAsked = new Api("{}");
            (await Channels(notAsked).FindAsync("https://www.youtube.com/watch?v=abc", Ct)).Should().BeNull();
            notAsked.Asked.Should().BeEmpty();
        }

        [Theory]
        [InlineData("@name", "forHandle", "@name")]
        [InlineData(" name.with-dots_1 ", "forHandle", "name.with-dots_1")]
        [InlineData(Id, "id", Id)]
        [InlineData("https://www.youtube.com/@name/videos", "forHandle", "@name")]
        [InlineData("m.youtube.com/@name?si=x", "forHandle", "@name")]
        [InlineData("https://www.youtube.com/@%C5%BC%C3%B3%C5%82w", "forHandle", "@żółw")]
        [InlineData("youtube.com/channel/" + Id, "id", Id)]
        [InlineData("youtube.com/user/OldName", "forUsername", "OldName")]
        [InlineData("youtube.com/c/Custom", "forHandle", "Custom")]
        [InlineData("", null, null)]
        [InlineData("two words", null, null)]
        [InlineData("a&part=b", null, null)]
        [InlineData("youtube.com/", null, null)]
        [InlineData("youtube.com/channel/short", null, null)]
        [InlineData("https://youtu.be/abc", null, null)]
        [InlineData("https://youtube.com.example.com/@name", null, null)]
        [InlineData("https://notyoutube.com/@name", null, null)]
        [InlineData("ftp://youtube.com/@name", null, null)]
        public void TheWaysToNameAChannel(string text, string? filter, string? value) =>
            YouTubeChannels.ParseAddress(text).Should().Be(filter is null ? null : (filter, value!));

        [Fact]
        public async Task WithoutAKey_NothingIsAsked()
        {
            var api = new Api("{}");
            await Channels(api, null).Invoking(c => c.GetAsync([Id], Ct)).Should().ThrowAsync<ChannelException>().WithMessage("*your own API key*");
            api.Asked.Should().BeEmpty();
        }

        [Theory]
        [InlineData(400, "API key not valid. Please pass a valid API key.", "YouTube answered with an error (400: API key not valid. Please pass a valid API key).")]
        [InlineData(403, "You have exceeded your <a href='/x'>quota</a>.", "YouTube answered with an error (403: You have exceeded your quota).")]
        public async Task WhatGoogleSays_IsPassedOn(int status, string message, string expected)
        {
            var api = new Api($$"""{ "error": { "code": {{status}}, "message": "{{message}}", "status": "X" } }""", (HttpStatusCode)status);
            await Channels(api).Invoking(c => c.CheckKeyAsync("other", Ct)).Should().ThrowAsync<ChannelException>().WithMessage(expected);
            api.Asked[0].Headers.GetValues("X-Goog-Api-Key").Should().Equal("other");
        }
    }
}
