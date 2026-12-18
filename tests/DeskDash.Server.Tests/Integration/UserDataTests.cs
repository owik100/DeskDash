using System.Text.Json.Nodes;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Settings;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>The data folder, settings.json and the listen address. Each test starts its own server with an empty data folder.</summary>
    public class UserDataTests
    {
        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        [Fact]
        public async Task FirstRun_UsesTheDataFolderFromSettings_AndCopiesTheDefaultDashboards()
        {
            await using var server = new FakeServerFactory();
            using var client = server.CreateDeviceClient();

            var list = JsonNode.Parse(await client.GetStringAsync("/api/dashboards", Ct))!.AsArray();

            server.Services.GetRequiredService<AppPaths>().DataDirectory.Should().Be(server.DataDirectory);
            server.Services.GetRequiredService<DashboardFolder>().Path.Should().Be(Path.Combine(server.DataDirectory, "dashboards"));
            File.Exists(Path.Combine(server.DataDirectory, "dashboards", "pc-monitoring.json")).Should().BeTrue();
            list.Select(d => (string)d!["id"]!).Should().Contain("pc-monitoring");
        }

        [Fact]
        public async Task LaterRuns_LeaveTheDashboardsFolderAlone()
        {
            await using var server = new FakeServerFactory();
            var folder = Path.Combine(server.DataDirectory, "dashboards");
            Directory.CreateDirectory(folder);
            File.WriteAllText(Path.Combine(folder, "mine.json"), """{ "id": "mine", "name": "Mine", "pages": [ { "id": "p", "name": "P" } ] }""");
            using var client = server.CreateDeviceClient();

            var list = JsonNode.Parse(await client.GetStringAsync("/api/dashboards", Ct))!.AsArray();

            list.Select(d => (string)d!["id"]!).Should().Equal(["mine"], "a deleted default dashboard must not come back");
        }

        [Fact]
        public async Task SettingsJson_OverridesAppSettings_FieldByField()
        {
            await using var server = new FakeServerFactory();
            Directory.CreateDirectory(server.DataDirectory);
            File.WriteAllText(Path.Combine(server.DataDirectory, "settings.json"), """
                // comments are allowed
                { "Logging": { "LogLevel": { "Default": "Debug" } } }
                """);

            var configuration = server.Services.GetRequiredService<IConfiguration>();

            configuration["Logging:LogLevel:Default"].Should().Be("Debug");
            configuration["Logging:LogLevel:Microsoft.AspNetCore"].Should().Be("Warning", "the rest still comes from appsettings.json");
        }

        [Fact]
        public async Task SettingsWrittenByTheStore_AreSeenWithoutRestart()
        {
            await using var server = new FakeServerFactory();
            var configuration = server.Services.GetRequiredService<IConfiguration>();
            var store = server.Services.GetRequiredService<SettingsStore>();
            store.Path.Should().Be(Path.Combine(server.DataDirectory, "settings.json"));

            store.Update(s => s["Demand"] = new JsonObject { ["HttpLeaseSeconds"] = 7 });

            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (configuration["Demand:HttpLeaseSeconds"] != "7" && DateTime.UtcNow < deadline)
            {
                await Task.Delay(50, Ct);
            }

            configuration["Demand:HttpLeaseSeconds"].Should().Be("7");
        }

        [Theory]
        [InlineData(null, null, "http://localhost:5267;https://0.0.0.0:5268")]
        [InlineData("6000", "6001", "http://localhost:6000;https://0.0.0.0:6001")]
        public void ListenAddress_HttpForThisComputer_HttpsOnEveryNetworkCard(string? port, string? securePort, string expected)
        {
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Server:Port"] = port, ["Server:SecurePort"] = securePort })
                .Build();

            UserData.ListenAddress(configuration, development: false).Should().Be(expected);
        }

        [Theory]
        [InlineData(true, "http://0.0.0.0:5267;https://0.0.0.0:5268")]
        [InlineData(false, "http://localhost:5267;https://0.0.0.0:5268")]
        public void DevHttp_OpensTheHttpPortToTheNetwork_OnlyInDevelopment(bool development, string expected)
        {
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Server:DevHttp"] = "true" })
                .Build();

            UserData.ListenAddress(configuration, development).Should().Be(expected);
            UserData.DevHttp(configuration, development).Should().Be(development);
        }

        [Theory]
        [InlineData("0")]
        [InlineData("70000")]
        public void ListenAddress_PortOutOfRange_UsesTheDefault(string port)
        {
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Server:Port"] = port })
                .Build();

            // The problem is logged at startup (LiveSettings); a typo must not stop the server.
            UserData.ListenAddress(configuration, development: false).Should().Be("http://localhost:5267;https://0.0.0.0:5268");
        }

        [Fact]
        public void DefaultDataDirectory_OnWindows_IsInAppData()
        {
            Assert.SkipUnless(OperatingSystem.IsWindows(), "Windows path");

            AppPaths.DefaultDataDirectory().Should().Be(
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "DeskDash"));
        }
    }
}
