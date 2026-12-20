using System.Net;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using DeskDash.Platform.Fake;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Tests.Usb;
using DeskDash.Server.Usb;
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

        public FakeMicrophoneController Microphone => Services.GetRequiredService<FakeMicrophoneController>();

        public FakeMediaController Media => Services.GetRequiredService<FakeMediaController>();

        public FakePlatformCapabilities Capabilities => Services.GetRequiredService<FakePlatformCapabilities>();

        public DeskDash.Core.Data.IDataStore Store => Services.GetRequiredService<DeskDash.Core.Data.IDataStore>();

        /// <summary>The server's data folder: its own temporary one, never the user's %APPDATA%\DeskDash. Deleted on dispose.</summary>
        public string DataDirectory { get; } = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        /// <summary>Phones on USB set up by the server ("Usb:AutoForward"): the admin panel then needs the admin key.</summary>
        public bool UsbAutoForward { get; init; }

        /// <summary>Starts in the Development environment with "Server": { "DevHttp": true }.</summary>
        public bool DevHttp { get; init; }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment(DevHttp ? "Development" : "Testing");
            builder.UseSetting("Platform", "fake");
            builder.UseSetting("DataDir", DataDirectory);
            builder.UseSetting("Admin:PanelPath", Path.Combine(DataDirectory, "admin-panel"));
            builder.UseSetting("Admin:PreviewPath", Path.Combine(DataDirectory, "preview"));
            builder.UseSetting("Admin:AppPath", Path.Combine(DataDirectory, "app"));
            if (UsbAutoForward)
            {
                builder.UseSetting(DeskDash.Server.Api.Admin.AdminKey.RequiredSetting, "true");
            }

            if (DevHttp)
            {
                builder.UseSetting("Server:DevHttp", "true");
            }

            // In case the setting is read before UseSetting applies: the last registration wins.
            builder.ConfigureTestServices(services =>
            {
                services.AddFakePlatform();
                services.AddSingleton<IStartupFilter, RemoteAddressFilter>();
                // Never the real adb: it would start the adb server on the machine running the tests.
                services.AddSingleton<FakeAdb>();
                services.AddSingleton<IAdb>(sp => sp.GetRequiredService<FakeAdb>());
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
            using var client = this.CreateDeviceClient();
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

    /// <summary>Clients of the device API, which answers paired devices only.</summary>
    public static class DeviceClients
    {
        /// <summary>Pairs a device straight in the server's registry and returns its token.</summary>
        public static string PairDevice(this WebApplicationFactory<Program> server, string name = "test-phone") =>
            server.Services.GetRequiredService<DeviceRegistry>().Add(name).Token;

        /// <summary>An HTTP client of a newly paired device: sends "Authorization: Bearer &lt;token&gt;".</summary>
        public static HttpClient CreateDeviceClient(this WebApplicationFactory<Program> server, string name = "test-phone")
        {
            var client = server.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", server.PairDevice(name));
            return client;
        }

        /// <summary>The viewer token the admin panel and its preview connect with.</summary>
        public static string ViewerToken(this WebApplicationFactory<Program> server) =>
            server.Services.GetRequiredService<ClientAccess>().ViewerToken;
    }

    /// <summary>What the admin panel sends: its header and the admin key's cookie.</summary>
    public static class AdminClients
    {
        /// <summary>The test server's admin key (admin.key in its own data folder).</summary>
        public static AdminKey AdminKey(this WebApplicationFactory<Program> server) =>
            server.Services.GetRequiredService<AdminKey>();

        /// <summary>The Cookie header of a browser that opened the panel's link with the key.</summary>
        public static string AdminCookie(this WebApplicationFactory<Program> server) =>
            $"{DeskDash.Server.Api.Admin.AdminKey.CookieName}={server.AdminKey().Value}";

        /// <summary>Adds the admin panel's header and cookie.</summary>
        public static void AddAdmin(this HttpRequestHeaders headers, WebApplicationFactory<Program> server)
        {
            headers.Add(AdminGuard.HeaderName, "1");
            headers.Add("Cookie", server.AdminCookie());
        }
    }
}
