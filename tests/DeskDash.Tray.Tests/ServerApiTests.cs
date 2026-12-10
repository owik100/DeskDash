using System.Net;
using FluentAssertions;
using Xunit;

namespace DeskDash.Tray.Tests
{
    public sealed class ServerApiTests : IDisposable
    {
        private readonly TempFolder _folder = new();
        private readonly Handler _handler = new();
        private readonly HttpClient _http;

        public ServerApiTests() => _http = new HttpClient(_handler);

        public void Dispose()
        {
            _http.Dispose();
            _folder.Dispose();
        }

        private CancellationToken Ct => TestContext.Current.CancellationToken;

        [Fact]
        public async Task Status_AsksAsTheAdmin_WithTheKey_AndCountsTheDevices()
        {
            var api = new ServerApi(_http, _folder.File("admin.key", "secret-key\r\n"));
            _handler.Answer = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{ "version": "1.2.0", "devices": [ {}, {} ], "usb": {} }"""),
            };

            var status = await api.GetStatusAsync(5267, Ct);

            status.Should().Be(new ServerStatus("1.2.0", 2));
            var request = _handler.Requests.Single();
            request.Method.Should().Be(HttpMethod.Get);
            request.RequestUri.Should().Be(new Uri("http://127.0.0.1:5267/api/admin/status"));
            request.Headers.GetValues("X-DeskDash-Admin").Should().Equal("1");
            request.Headers.GetValues("Cookie").Should().Equal("deskdash-admin=secret-key");
        }

        [Fact]
        public async Task Status_WithoutAKeyFile_StillAsks_AndARefusalIsNull()
        {
            var api = new ServerApi(_http, Path.Combine(_folder.Path, "admin.key"));
            _handler.Answer = new HttpResponseMessage(HttpStatusCode.Forbidden);

            (await api.GetStatusAsync(5267, Ct)).Should().BeNull();
            _handler.Requests.Single().Headers.Contains("Cookie").Should().BeFalse();
        }

        [Fact]
        public async Task NoServer_IsNull()
        {
            var api = new ServerApi(_http, Path.Combine(_folder.Path, "admin.key"));
            _handler.Fails = true;

            (await api.GetStatusAsync(5267, Ct)).Should().BeNull();
            (await api.StopAsync(5267, Ct)).Should().BeFalse();
        }

        [Fact]
        public async Task Stop_PostsToTheStopEndpoint()
        {
            var api = new ServerApi(_http, _folder.File("admin.key", "k"));
            _handler.Answer = new HttpResponseMessage(HttpStatusCode.Accepted);

            (await api.StopAsync(5300, Ct)).Should().BeTrue();

            var request = _handler.Requests.Single();
            request.Method.Should().Be(HttpMethod.Post);
            request.RequestUri.Should().Be(new Uri("http://127.0.0.1:5300/api/admin/server/stop"));
        }

        [Fact]
        public void ThePanelLink_CarriesTheKey()
        {
            new ServerApi(_http, _folder.File("admin.key", "a+b/c")).PanelUrl(5267).Should().Be("http://localhost:5267/admin/?key=a%2Bb%2Fc");
            new ServerApi(_http, Path.Combine(_folder.Path, "none.key")).PanelUrl(5267).Should().Be("http://localhost:5267/admin/");
        }

        private sealed class Handler : HttpMessageHandler
        {
            public List<HttpRequestMessage> Requests { get; } = [];

            public HttpResponseMessage Answer { get; set; } = new(HttpStatusCode.OK);

            public bool Fails { get; set; }

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Requests.Add(request);
                return Fails ? throw new HttpRequestException("refused") : Task.FromResult(Answer);
            }
        }
    }
}
