using System.Collections.Concurrent;
using System.Net;
using System.Text;
using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>Answers in the form of Twitch's sign-in and API; nothing here goes to the internet.</summary>
    public sealed class TwitchChannelsTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly Twitch _twitch = new();
        private readonly Clock _time = new();
        private readonly TwitchAccount _account;
        private readonly TwitchChannels _channels;

        public TwitchChannelsTests()
        {
            _account = Account();
            _channels = new TwitchChannels(_account, _twitch);
        }

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private TwitchTokenStore Store => new(Path.Combine(_folder, "twitch.json"), new Plain(), NullLogger<TwitchTokenStore>.Instance);

        private TwitchAccount Account() => new(Store, _time, NullLogger<TwitchAccount>.Instance, _twitch);

        public void Dispose()
        {
            _channels.Dispose();
            _account.Dispose();
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private sealed class Clock : TimeProvider
        {
            public DateTimeOffset Now { get; set; } = new(2027, 1, 2, 12, 0, 0, TimeSpan.Zero);

            public override DateTimeOffset GetUtcNow() => Now;
        }

        private sealed class Plain : ISecretProtector
        {
            public string Protect(string secret) => secret;

            public string? Unprotect(string encrypted) => encrypted;
        }

        /// <summary>Takes each refresh token once, as Twitch does, and only the last access token it gave.</summary>
        private sealed class Twitch : HttpMessageHandler
        {
            private int _given;

            public ConcurrentQueue<string> Asked { get; } = [];
            public bool Confirmed { get; set; }
            public bool Denied { get; set; }
            public string Refresh { get; set; } = "";
            public string Access { get; set; } = "";

            public int Count(string part) => Asked.Count(a => a.Contains(part, StringComparison.Ordinal));

            protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                var form = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
                Asked.Enqueue($"{request.Method} {request.RequestUri!.PathAndQuery} {form}");
                var (status, body) = Answer(request, form);
                return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            }

            private (HttpStatusCode, string) Answer(HttpRequestMessage request, string form)
            {
                var token = request.Headers.Authorization?.Parameter;
                switch (request.RequestUri!.AbsolutePath)
                {
                    case "/oauth2/device":
                        return (HttpStatusCode.OK, """{"device_code":"dev","expires_in":1800,"interval":1,"user_code":"KZQGMNJF","verification_uri":"https://www.twitch.tv/activate?device-code=KZQGMNJF"}""");
                    case "/oauth2/token" when form.Contains("device_code=dev", StringComparison.Ordinal):
                        return Confirmed ? Tokens() : (HttpStatusCode.BadRequest, $$"""{"status":400,"message":"{{(Denied ? "invalid device code" : "authorization_pending")}}"}""");
                    case "/oauth2/token":
                        return form.EndsWith($"refresh_token={Refresh}", StringComparison.Ordinal) ? Tokens() : (HttpStatusCode.BadRequest, """{"error":"Bad Request","status":400,"message":"Invalid refresh token"}""");
                    case "/oauth2/revoke":
                        return (HttpStatusCode.OK, "");
                }

                if (token != Access)
                {
                    return (HttpStatusCode.Unauthorized, """{"error":"Unauthorized","status":401,"message":"Invalid OAuth token"}""");
                }

                return (HttpStatusCode.OK, request.RequestUri.PathAndQuery switch
                {
                    "/oauth2/validate" => """{"login":"me"}""",
                    "/helix/users?login=monstercat" or "/helix/users?id=27446517&id=5" => """{"data":[{"id":"27446517","login":"monstercat","display_name":"Monstercat"}]}""",
                    "/helix/channels/followers?broadcaster_id=27446517&first=1" => """{"total":802117,"data":[],"pagination":{}}""",
                    _ => """{"data":[]}""",
                });
            }

            private (HttpStatusCode, string) Tokens()
            {
                var n = ++_given;
                (Access, Refresh) = ($"access{n}", $"refresh{n}");
                return (HttpStatusCode.OK, $$"""{"access_token":"{{Access}}","refresh_token":"{{Refresh}}","expires_in":14400,"token_type":"bearer"}""");
            }
        }

        private void Connected()
        {
            _twitch.Refresh = "first";
            Store.Save("first");
        }

        private static async Task Until(Func<bool> done)
        {
            for (var i = 0; i < 200 && !done(); i++)
            {
                await Task.Delay(50, Ct);
            }

            done().Should().BeTrue();
        }

        [Fact]
        public async Task TheNumbers_AreReadByTheConnectedAccount_AndOneThatIsGoneIsLeftOut()
        {
            Connected();
            (await _channels.FindAsync("twitch.tv/Monstercat", Ct)).Should().Be(new FoundChannel("27446517", "Monstercat"));
            (await _channels.FindAsync("twitch.tv/nobody", Ct)).Should().BeNull();

            (await _channels.GetAsync(["27446517", "5"], Ct)).Should().BeEquivalentTo(new Dictionary<string, ChannelReport>
            {
                ["27446517"] = new("Monstercat", new Uri("https://www.twitch.tv/monstercat"), 802_117, null, null),
            });
            _twitch.Count("grant_type=refresh_token").Should().Be(1);
            Store.Current.Should().Be("refresh1", "the next one is kept: Twitch takes each once");
        }

        [Fact]
        public async Task WithoutAnAccount_NothingIsAsked()
        {
            await _channels.Invoking(c => c.GetAsync(["5"], Ct)).Should().ThrowAsync<ChannelException>().WithMessage("*connect it under Settings*");
            (await _channels.FindAsync("two words", Ct)).Should().BeNull();
            _twitch.Asked.Should().BeEmpty();
        }

        [Fact]
        public async Task AToken_IsCheckedEveryHour_AndRenewedWhenItEnds()
        {
            Connected();
            await _channels.FindAsync("twitch.tv/monstercat", Ct);
            _time.Now += TimeSpan.FromMinutes(61);
            await _channels.FindAsync("twitch.tv/monstercat", Ct);
            await _channels.FindAsync("twitch.tv/monstercat", Ct);
            (_twitch.Count("/oauth2/validate"), _twitch.Count("grant_type=refresh_token")).Should().Be((1, 1));

            _time.Now += TimeSpan.FromHours(3);
            await _channels.FindAsync("twitch.tv/monstercat", Ct);
            _twitch.Count("grant_type=refresh_token").Should().Be(2);

            // Refused before its time; the requests at once renew it once.
            _twitch.Access = "other";
            await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => _channels.FindAsync("twitch.tv/monstercat", Ct)));
            _twitch.Count("grant_type=refresh_token").Should().Be(3);
            _account.State.Should().Be(new TwitchState(true));
        }

        [Fact]
        public async Task AConnectionTwitchEnded_IsForgotten_AndSaidSo()
        {
            Connected();
            _twitch.Refresh = "used";
            await _channels.Invoking(c => c.GetAsync(["5"], Ct)).Should().ThrowAsync<ChannelException>().WithMessage("Twitch has ended the connection*");
            _account.State.Connected.Should().BeFalse();
            _account.State.Problem.Should().Contain("Connect it again");
            Store.Current.Should().BeNull();
        }

        [Fact]
        public async Task TheUser_ConnectsByConfirmingACode()
        {
            var calls = 0;
            var state = await _account.ConnectAsync(() => calls++, Ct);
            state.Should().Be(new TwitchState(false, new TwitchCode("KZQGMNJF", new Uri("https://www.twitch.tv/activate?device-code=KZQGMNJF"))));
            (await _account.ConnectAsync(() => calls++, Ct)).Should().Be(state, "the same code while it waits");
            _twitch.Count("/oauth2/device").Should().Be(1);

            await Until(() => _twitch.Count("device_code=dev") > 0);
            _account.State.Should().Be(state);
            _twitch.Confirmed = true;
            await Until(() => calls == 1);
            _account.State.Should().Be(new TwitchState(true));
            Store.Current.Should().Be("refresh1");

            await _account.DisconnectAsync(Ct);
            _account.State.Should().Be(new TwitchState(false));
            Store.Current.Should().BeNull();
            _twitch.Count("/oauth2/revoke").Should().Be(1);
        }

        [Fact]
        public async Task ACodeThatIsRefused_OrTakesTooLong_IsSaidSo()
        {
            _twitch.Denied = true;
            await _account.ConnectAsync(() => { }, Ct);
            await Until(() => _account.State.Code is null);
            _account.State.Problem.Should().Contain("invalid device code");

            _twitch.Denied = false;
            (await _account.ConnectAsync(() => { }, Ct)).Problem.Should().BeNull();
            _time.Now += TimeSpan.FromHours(1);
            await Until(() => _account.State.Code is null);
            _account.State.Problem.Should().Contain("in time");
        }

        [Theory]
        [InlineData("twitch.tv/Name_1", "name_1")]
        [InlineData(" https://www.twitch.tv/name/videos?filter=all ", "name")]
        [InlineData("m.twitch.tv/name", "name")]
        [InlineData("twitch.tv", null)]
        [InlineData("twitch.tv/videos/123", null)]
        [InlineData("twitch.tv/a%26b", null)]
        [InlineData("Name_1", "name_1")]
        [InlineData(" @name ", "name")]
        [InlineData("two words", null)]
        [InlineData("a&login=b", null)]
        [InlineData("", null)]
        [InlineData("https://twitch.tv.example.com/name", null)]
        [InlineData("https://nottwitch.tv/name", null)]
        [InlineData("youtube.com/@name", null)]
        public void TheWaysToNameAChannel(string text, string? login) => TwitchChannels.ParseAddress(text).Should().Be(login);
    }
}
