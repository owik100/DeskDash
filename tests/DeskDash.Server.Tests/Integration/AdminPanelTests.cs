using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using DeskDash.Server.Api.Admin;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// The built admin panel at /admin and the phone app built for the browser at /preview. Their folders are the test
    /// server's own temporary ones.
    /// </summary>
    public sealed class AdminPanelTests : IAsyncLifetime
    {
        // Phones on USB set up: the pages need the admin key.
        private readonly FakeServerFactory _server = new() { UsbAutoForward = true };
        private HttpClient _client = null!;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private string PanelFolder => Path.Combine(_server.DataDirectory, "admin-panel");

        private string PreviewFolder => Path.Combine(_server.DataDirectory, "preview");

        private string AppFolder => Path.Combine(_server.DataDirectory, "app");

        public ValueTask InitializeAsync()
        {
            // A browser that has opened the panel's link with the key.
            _client = _server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            _client.DefaultRequestHeaders.Add("Cookie", _server.AdminCookie());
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
            BuildPanel();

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
        public async Task Preview_NotBuilt_SaysHowToBuildIt()
        {
            var response = await _client.GetAsync("/preview/", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await response.Content.ReadAsStringAsync(Ct)).Should().Contain("npm run build:preview");
        }

        [Fact]
        public async Task Preview_ServesItsFiles_AndIndexForTheAppsOwnPaths()
        {
            Directory.CreateDirectory(Path.Combine(PreviewFolder, "_expo"));
            File.WriteAllText(Path.Combine(PreviewFolder, "index.html"), "<!DOCTYPE html><title>preview</title>");
            File.WriteAllText(Path.Combine(PreviewFolder, "_expo", "entry-abc.js"), "console.log('app')");

            var script = await _client.GetAsync("/preview/_expo/entry-abc.js", Ct);
            var settings = await _client.GetAsync("/preview/settings", Ct);
            var panel = await _client.GetAsync("/admin/settings", Ct);

            script.StatusCode.Should().Be(HttpStatusCode.OK);
            settings.StatusCode.Should().Be(HttpStatusCode.OK);
            (await settings.Content.ReadAsStringAsync(Ct)).Should().Contain("<title>preview</title>", "the app shows its own page");
            panel.StatusCode.Should().Be(HttpStatusCode.NotFound, "the panel has no paths of its own");
        }

        [Fact]
        public async Task Preview_FromAnotherComputer_IsRefused()
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, "/preview/");
            request.Headers.Add(FakeServerFactory.RemoteAddressHeader, "192.168.0.50");

            var response = await _client.SendAsync(request, Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task WithoutTheKey_SaysWhereTheLinkIs_WithoutTheKey()
        {
            BuildPanel();
            using var browser = _server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

            foreach (var path in new[] { "/admin/", "/admin/assets/index-abc123.js", "/preview/" })
            {
                var response = await browser.GetAsync(path, Ct);

                response.StatusCode.Should().Be(HttpStatusCode.Forbidden, path);
                var page = await response.Content.ReadAsStringAsync(Ct);
                page.Should().Contain("?key=...").And.Contain("admin.key").And.NotContain(_server.AdminKey().Value);
            }
        }

        [Fact]
        public async Task WithoutUsbPhones_ThePanelOpensWithoutTheKey_AndGivesIt()
        {
            await using var server = new FakeServerFactory();
            var panel = Path.Combine(server.DataDirectory, "admin-panel");
            Directory.CreateDirectory(panel);
            File.WriteAllText(Path.Combine(panel, "index.html"), "<!DOCTYPE html><title>panel</title>");
            using var browser = server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

            var response = await browser.GetAsync("/admin/", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            response.Headers.GetValues("Set-Cookie").Single().Should().StartWith($"{AdminKey.CookieName}={server.AdminKey().Value};");
        }

        [Fact]
        public async Task TheLinkWithTheKey_GivesTheCookie_AndDropsTheKeyFromTheAddress()
        {
            BuildPanel();
            // The client keeps cookies, as a browser does.
            using var browser = _server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

            var link = await browser.GetAsync($"/admin/?key={_server.AdminKey().Value}", Ct);

            link.StatusCode.Should().Be(HttpStatusCode.Redirect);
            link.Headers.Location!.ToString().Should().Be("/admin/");
            var cookie = link.Headers.GetValues("Set-Cookie").Single();
            cookie.Should().StartWith(AdminKey.CookieName + "=").And.Contain("httponly").And.Contain("samesite=strict").And.Contain("path=/");
            (await browser.GetAsync("/admin/", Ct)).StatusCode.Should().Be(HttpStatusCode.OK, "the cookie opens the panel from now on");
        }

        [Fact]
        public async Task ALinkWithAnotherKey_IsRefused()
        {
            BuildPanel();
            using var browser = _server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

            var response = await browser.GetAsync("/admin/?key=old-key-from-before", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
            response.Headers.Contains("Set-Cookie").Should().BeFalse();
            (await browser.GetAsync("/admin/", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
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

        [Fact]
        public async Task BrowserApp_NotBuilt_WhenEnabled_SaysHowToBuildIt()
        {
            await using var server = new FakeServerFactory();
            using var admin = server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(server);
            (await admin.PutAsJsonAsync("/api/admin/settings", new { browser = new { enabled = true } }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            Directory.CreateDirectory(Path.Combine(server.DataDirectory, "app"));
            using var browser = server.CreateClient();
            browser.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, "192.168.0.50");

            var response = await browser.GetAsync("/app/", Ct);

            response.StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await response.Content.ReadAsStringAsync(Ct)).Should().Contain("npm run build:app");
        }

        [Fact]
        public async Task BrowserApp_WhenEnabled_ServesIndexAssetsAndOwnPathsFromTheNetwork()
        {
            await using var server = new FakeServerFactory();
            using var admin = server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(server);
            (await admin.PutAsJsonAsync("/api/admin/settings", new { browser = new { enabled = true } }, Ct)).StatusCode.Should().Be(HttpStatusCode.OK);
            var folder = Path.Combine(server.DataDirectory, "app");
            Directory.CreateDirectory(Path.Combine(folder, "_expo"));
            File.WriteAllText(Path.Combine(folder, "index.html"), "<!DOCTYPE html><title>browser</title>");
            File.WriteAllText(Path.Combine(folder, "_expo", "entry-abc.js"), "console.log('app')");
            File.WriteAllText(Path.Combine(folder, "manifest.json"), "{}");
            using var browser = server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            browser.DefaultRequestHeaders.Add(FakeServerFactory.RemoteAddressHeader, "192.168.0.50");

            var root = await browser.GetAsync("/app", Ct);
            var index = await browser.GetAsync("/app/", Ct);
            var script = await browser.GetAsync("/app/_expo/entry-abc.js", Ct);
            var manifest = await browser.GetAsync("/app/manifest.json", Ct);
            var settings = await browser.GetAsync("/app/settings", Ct);

            root.StatusCode.Should().Be(HttpStatusCode.Redirect);
            root.Headers.Location!.ToString().Should().Be("/app/");
            index.StatusCode.Should().Be(HttpStatusCode.OK);
            (await index.Content.ReadAsStringAsync(Ct)).Should().Contain("<title>browser</title>");
            script.StatusCode.Should().Be(HttpStatusCode.OK);
            script.Headers.CacheControl!.ToString().Should().Contain("immutable");
            index.Headers.CacheControl!.ToString().Should().Be("no-cache");
            manifest.StatusCode.Should().Be(HttpStatusCode.OK);
            manifest.Headers.CacheControl!.ToString().Should().Be("no-cache", "its name stays the same when it changes");
            settings.StatusCode.Should().Be(HttpStatusCode.OK);
            (await settings.Content.ReadAsStringAsync(Ct)).Should().Contain("<title>browser</title>", "the app shows its own path");
        }

        private void BuildPanel()
        {
            Directory.CreateDirectory(Path.Combine(PanelFolder, "assets"));
            File.WriteAllText(Path.Combine(PanelFolder, "index.html"), "<!DOCTYPE html><title>panel</title>");
            File.WriteAllText(Path.Combine(PanelFolder, "assets", "index-abc123.js"), "console.log('panel')");
        }
    }
}
