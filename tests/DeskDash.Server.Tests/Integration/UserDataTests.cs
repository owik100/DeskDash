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
            using var client = server.CreateClient();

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
            using var client = server.CreateClient();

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
                { "Thresholds": { "cpu.usage": { "Warning": 50 } } }
                """);

            var configuration = server.Services.GetRequiredService<IConfiguration>();

            configuration["Thresholds:cpu.usage:Warning"].Should().Be("50");
            configuration["Thresholds:cpu.usage:Critical"].Should().Be("95", "the rest still comes from appsettings.json");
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
        [InlineData(null, null, "http://0.0.0.0:5267")]
        [InlineData("6000", "true", "http://0.0.0.0:6000")]
        [InlineData("6000", "false", "http://localhost:6000")]
        public void ListenAddress_FromPortAndLanAccess(string? port, string? allowLan, string expected)
        {
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Server:Port"] = port, ["Server:AllowLan"] = allowLan })
                .Build();

            UserData.ListenAddress(configuration).Should().Be(expected);
        }

        [Theory]
        [InlineData("0")]
        [InlineData("70000")]
        public void ListenAddress_PortOutOfRange_SaysWhatIsWrong(string port)
        {
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Server:Port"] = port })
                .Build();

            var act = () => UserData.ListenAddress(configuration);

            act.Should().Throw<InvalidOperationException>().WithMessage("*Server:Port*1 and 65535*");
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
