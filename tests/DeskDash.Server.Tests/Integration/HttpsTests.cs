using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// HTTPS on real sockets, set up by the server's own <see cref="UserData.AddUserData"/> as Program does: the
    /// certificate it shows is the one pairing pins. HTTP and HTTPS on loopback only, on free ports: never the user's
    /// server (5267, 5268), and nothing opened to the network (no firewall prompt). (WebApplicationFactory's UseKestrel
    /// makes a Kestrel of its own, without the server's HTTPS setup, so it can't show this.)
    /// <para>
    /// Run on CI, and locally only with DESKDASH_TLS_TESTS=1: an antivirus that scans HTTPS (Avast's Web Shield) catches
    /// a TLS client on this computer, hangs on the self-signed certificate, and can take the computer's DNS down with it.
    /// The server itself is not affected: on a real PC the phone is the TLS client, not this computer.
    /// </para>
    /// </summary>
    public sealed class HttpsTests : IAsyncLifetime
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly string _https = $"https://127.0.0.1:{FreePort()}";
        private WebApplication? _app;

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private ServerCertificate Certificate => _app!.Services.GetRequiredService<ServerCertificate>();

        /// <summary>GitHub Actions sets CI=true.</summary>
        private static bool Enabled =>
            Environment.GetEnvironmentVariable("CI") == "true" || Environment.GetEnvironmentVariable("DESKDASH_TLS_TESTS") == "1";

        public async ValueTask InitializeAsync()
        {
            if (!Enabled)
            {
                return;
            }

            // Like the server started with --urls: the addresses are given, the certificate is still the server's.
            string[] args = ["--DataDir", _folder, "--urls", $"http://127.0.0.1:{FreePort()};{_https}"];
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, EnvironmentName = "Testing" });
            builder.AddUserData(args);
            _app = builder.Build();
            _app.MapGet("/ping", (HttpRequest request) => request.IsHttps ? "https" : "http");
            await _app.StartAsync(Ct);
        }

        public async ValueTask DisposeAsync()
        {
            if (_app is not null)
            {
                await _app.StopAsync();
                await _app.DisposeAsync();
            }

            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private static void SkipUnlessEnabled() =>
            Assert.SkipUnless(Enabled, "Real TLS connections: on CI, or with DESKDASH_TLS_TESTS=1 (an HTTPS-scanning antivirus can hang them)");

        [Fact]
        public async Task AClientPinningTheFingerprint_IsServedOverHttps()
        {
            SkipUnlessEnabled();
            using var phone = Pinned(Certificate.Fingerprint);

            (await phone.GetStringAsync("/ping", Ct)).Should().Be("https");
        }

        [Fact]
        public async Task AnotherFingerprint_IsRefused_BeforeAnythingIsSent()
        {
            SkipUnlessEnabled();
            using var phone = Pinned(new string('0', 64));

            await phone.Invoking(c => c.GetStringAsync("/ping", Ct)).Should().ThrowAsync<HttpRequestException>(
                "the phone refuses a certificate it did not pair with");
        }

        [Fact]
        public async Task ANewCertificate_IsShownToNewConnections_WithoutARestart()
        {
            SkipUnlessEnabled();
            var old = Certificate.Fingerprint;

            var renewed = Certificate.Renew();

            using var stale = Pinned(old);
            await stale.Invoking(c => c.GetStringAsync("/ping", Ct)).Should().ThrowAsync<HttpRequestException>();
            using var fresh = Pinned(renewed);
            (await fresh.GetStringAsync("/ping", Ct)).Should().Be("https");
        }

        /// <summary>An HTTPS client that trusts only the certificate with <paramref name="fingerprint"/>, as the app does.</summary>
        private HttpClient Pinned(string fingerprint) => new(new SocketsHttpHandler
        {
            SslOptions =
            {
                RemoteCertificateValidationCallback = (_, certificate, _, _) =>
                    certificate is not null && Convert.ToHexStringLower(SHA256.HashData(certificate.GetRawCertData())) == fingerprint,
            },
        })
        {
            BaseAddress = new Uri(_https),
        };

        /// <summary>A port nothing listens on now; the operating system picks it.</summary>
        private static int FreePort()
        {
            using var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            return ((IPEndPoint)listener.LocalEndpoint).Port;
        }
    }
}
