using System.Text.Json.Nodes;
using DeskDash.Platform.Fake;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>
    /// The real server, in memory, on the fake platform: no hardware, no admin rights, runs on CI.
    /// </summary>
    public sealed class FakeServerFactory : WebApplicationFactory<Program>
    {
        public FakeSystemMetricsSource Metrics => Services.GetRequiredService<FakeSystemMetricsSource>();

        public FakeAudioController Audio => Services.GetRequiredService<FakeAudioController>();

        public FakePlatformCapabilities Capabilities => Services.GetRequiredService<FakePlatformCapabilities>();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("Platform", "fake");

            // In case the setting is read before UseSetting applies: the last registration wins.
            builder.ConfigureTestServices(services => services.AddFakePlatform());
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
