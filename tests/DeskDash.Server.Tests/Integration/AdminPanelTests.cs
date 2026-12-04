using System.Net;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The built admin panel at /admin. The panel folder is the test server's own temporary one.</summary>
    public sealed class AdminPanelTests : IAsyncLifetime
    {
        private readonly FakeServerFactory _server = new();
        private HttpClient _client = null!;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private string PanelFolder => Path.Combine(_server.DataDirectory, "admin-panel");

        public ValueTask InitializeAsync()
        {
            _client = _server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            return ValueTask.CompletedTask;
        }

        public async ValueTask DisposeAsync()
        {
            _client.Dispose();
            await _server.DisposeAsync();
        }

        [Fact]
        public async Task NotBuilt_SaysHowToBuildIt()
        {
            var response = await _client.GetAsync("/admin/", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await response.Content.ReadAsStringAsync(Ct)).Should().Contain("npm run build");
        }

        [Fact]
        public async Task Built_ServesIndexAndAssets()
        {
            Directory.CreateDirectory(Path.Combine(PanelFolder, "assets"));
            File.WriteAllText(Path.Combine(PanelFolder, "index.html"), "<!DOCTYPE html><title>panel</title>");
            File.WriteAllText(Path.Combine(PanelFolder, "assets", "index-abc123.js"), "console.log('panel')");

            var index = await _client.GetAsync("/admin/", Ct);
            var script = await _client.GetAsync("/admin/assets/index-abc123.js", Ct);

            index.StatusCode.Should().Be(HttpStatusCode.OK);
            (await index.Content.ReadAsStringAsync(Ct)).Should().Contain("<title>panel</title>");
            index.Headers.CacheControl!.NoCache.Should().BeTrue("index.html names the files of the current build");
            script.StatusCode.Should().Be(HttpStatusCode.OK);
            script.Headers.CacheControl!.ToString().Should().Contain("immutable");
        }

        [Fact]
        public async Task WithoutTrailingSlash_Redirects()
        {
            var response = await _client.GetAsync("/admin", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Redirect);
            response.Headers.Location!.ToString().Should().Be("/admin/");
        }

        [Fact]
        public async Task FromAnotherComputer_IsRefused()
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, "/admin/");
            request.Headers.Add(FakeServerFactory.RemoteAddressHeader, "192.168.0.50");

            var response = await _client.SendAsync(request, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await response.Content.ReadAsStringAsync(Ct)).Should().Contain("only on the computer running the server");
        }
    }
}
