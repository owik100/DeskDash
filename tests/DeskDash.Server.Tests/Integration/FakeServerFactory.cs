using System.Net;
using System.Text.Json.Nodes;
using DeskDash.Platform.Fake;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// The real server, in memory, on the fake platform: no hardware, no admin rights, runs on CI.
    /// </summary>
    public class FakeServerFactory : WebApplicationFactory<Program>
    {
        public FakeSystemMetricsSource Metrics => Services.GetRequiredService<FakeSystemMetricsSource>();

        public FakeAudioController Audio => Services.GetRequiredService<FakeAudioController>();

        public FakePlatformCapabilities Capabilities => Services.GetRequiredService<FakePlatformCapabilities>();

        public DeskDash.Core.Data.IDataStore Store => Services.GetRequiredService<DeskDash.Core.Data.IDataStore>();

        /// <summary>The server's data folder: its own temporary one, never the user's %APPDATA%\DeskDash. Deleted on dispose.</summary>
        public string DataDirectory { get; } = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("Platform", "fake");
            builder.UseSetting("DataDir", DataDirectory);
            builder.UseSetting("Admin:PanelPath", Path.Combine(DataDirectory, "admin-panel"));
            builder.UseSetting("Admin:PreviewPath", Path.Combine(DataDirectory, "preview"));

            // In case the setting is read before UseSetting applies: the last registration wins.
            builder.ConfigureTestServices(services =>
            {
                services.AddFakePlatform();
                services.AddSingleton<IStartupFilter, RemoteAddressFilter>();
            });
        }

        /// <summary>
        /// Header with the client address a request seems to come from; without it, 127.0.0.1. The in-memory test
        /// server has no sockets, so it leaves the address empty; the admin API refuses requests without one.
        /// </summary>
        public const string RemoteAddressHeader = "X-Test-Remote-Address";

        private sealed class RemoteAddressFilter : IStartupFilter
        {
            public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
            {
                app.Use((context, nextMiddleware) =>
                {
                    var header = context.Request.Headers[RemoteAddressHeader].ToString();
                    context.Connection.RemoteIpAddress = header.Length > 0 ? IPAddress.Parse(header) : IPAddress.Loopback;
                    return nextMiddleware(context);
                });
                next(app);
            };
        }

        public override async ValueTask DisposeAsync()
        {
            await base.DisposeAsync();
            DeleteDataDirectory();
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            DeleteDataDirectory();
        }

        private void DeleteDataDirectory()
        {
            try
            {
                if (Directory.Exists(DataDirectory))
                {
                    Directory.Delete(DataDirectory, recursive: true);
                }
            }
            catch (IOException)
            {
                // A file still open by a watcher; the temp folder is cleaned up by the system later.
            }
        }

        /// <summary>Polls GET /api/data until <paramref name="until"/> holds for the "values" object, or fails after 5 s.</summary>
        public async Task<JsonObject> WaitForDataAsync(string keys, Func<JsonObject, bool> until)
        {
            using var client = CreateClient();
            var deadline = DateTime.UtcNow.AddSeconds(5);
            JsonObject? last = null;
            while (DateTime.UtcNow < deadline)
            {
                var json = JsonNode.Parse(await client.GetStringAsync($"/api/data?keys={keys}"))!.AsObject();
                last = json["values"]!.AsObject();
                if (until(last))
                {
                    return last;
                }

                await Task.Delay(100);
            }

            throw new TimeoutException($"Condition not met within 5 s. Last values: {last?.ToJsonString()}");
        }
    }
}
