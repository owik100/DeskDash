using System.Text.Json.Nodes;
using DeskDash.Core.Devices;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Devices
{
    public sealed class DeviceRegistryTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ManualTimeProvider _time = new();

        private string FilePath => Path.Combine(_folder, "devices.json");

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private DeviceRegistry NewRegistry() => new(FilePath, _time, NullLogger<DeviceRegistry>.Instance);

        [Fact]
        public void WithoutAFile_NoDeviceIsPaired_AndNothingIsCreated()
        {
            var registry = NewRegistry();

            registry.All().Should().BeEmpty();
            registry.FileError.Should().BeNull();
            File.Exists(FilePath).Should().BeFalse();
        }

        [Fact]
        public void Add_GivesATokenThatFindsTheDevice()
        {
            var registry = NewRegistry();

            var paired = registry.Add("  Pixel 7 ");

            paired.Device.Name.Should().Be("Pixel 7");
            paired.Device.PairedAt.Should().Be(_time.Now);
            paired.Device.DashboardId.Should().BeNull();
            paired.Device.Kind.Should().Be(DeviceKind.App);
            paired.Token.Length.Should().BeGreaterThanOrEqualTo(40, "32 random bytes");
            registry.FindByToken(paired.Token).Should().Be(paired.Device);
        }

        [Fact]
        public void ABrowser_IsMarkedInTheFile_AndKnownAfterARestart()
        {
            var registry = NewRegistry();

            var paired = registry.Add("Safari on iPhone", DeviceKind.Browser);

            paired.Device.Kind.Should().Be(DeviceKind.Browser);
            JsonNode.Parse(File.ReadAllText(FilePath))!["devices"]![0]!["kind"]!.GetValue<string>().Should().Be("browser");
            NewRegistry().FindByToken(paired.Token)!.Kind.Should().Be(DeviceKind.Browser);
        }

        [Fact]
        public void ADeviceFromBeforeKinds_IsAnApp()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(FilePath, """{ "devices": [ { "id": "a", "name": "Old phone", "tokenHash": "1" } ] }""");

            NewRegistry().All().Single().Kind.Should().Be(DeviceKind.App);
        }

        [Fact]
        public void TheFile_HoldsTheTokensHash_NotTheToken()
        {
            var paired = NewRegistry().Add("Pixel 7");

            var text = File.ReadAllText(FilePath);
            text.Should().NotContain(paired.Token);
            var device = JsonNode.Parse(text)!["devices"]![0]!;
            device["tokenHash"]!.GetValue<string>().Should().Be(DeviceRegistry.HashOf(paired.Token));
            device["id"]!.GetValue<string>().Should().Be(paired.Device.Id);
            device["name"]!.GetValue<string>().Should().Be("Pixel 7");
        }

        [Fact]
        public void APairedDevice_IsKnownAfterARestart()
        {
            var paired = NewRegistry().Add("Pixel 7");

            var again = NewRegistry();

            again.FindByToken(paired.Token).Should().Be(paired.Device);
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("not-a-token")]
        public void AWrongToken_FindsNothing(string? token)
        {
            var registry = NewRegistry();
            registry.Add("Pixel 7");

            registry.FindByToken(token).Should().BeNull();
        }

        [Fact]
        public void EachDevice_GetsItsOwnIdAndToken()
        {
            var registry = NewRegistry();

            var first = registry.Add("Phone");
            var second = registry.Add("Phone");

            second.Device.Id.Should().NotBe(first.Device.Id);
            second.Token.Should().NotBe(first.Token);
            registry.All().Select(d => d.Id).Should().Equal(first.Device.Id, second.Device.Id);
        }

        [Fact]
        public void Remove_StopsTheToken_AlsoAfterARestart()
        {
            var registry = NewRegistry();
            var paired = registry.Add("Pixel 7");
            var other = registry.Add("Tablet");

            registry.Remove(paired.Device.Id).Should().BeTrue();

            registry.FindByToken(paired.Token).Should().BeNull();
            NewRegistry().FindByToken(paired.Token).Should().BeNull();
            NewRegistry().FindByToken(other.Token).Should().NotBeNull();
            registry.Remove(paired.Device.Id).Should().BeFalse("already unpaired");
        }

        [Fact]
        public void Update_RenamesAndSetsTheDashboard_KeepingTheToken()
        {
            var registry = NewRegistry();
            var paired = registry.Add("Pixel 7");

            var updated = registry.Update(paired.Device.Id, "Desk phone", "pc-monitoring");

            updated.Should().Be(paired.Device with { Name = "Desk phone", DashboardId = "pc-monitoring" });
            NewRegistry().FindByToken(paired.Token).Should().Be(updated);

            registry.Update(paired.Device.Id, "Desk phone", "")!.DashboardId.Should().BeNull();
            registry.Update("nope", "x", null).Should().BeNull();
        }

        [Theory]
        [InlineData(null, "Device")]
        [InlineData("   ", "Device")]
        [InlineData(" Pixel ", "Pixel")]
        public void CleanName_TrimsAndFillsIn(string? name, string expected)
        {
            DeviceRegistry.CleanName(name).Should().Be(expected);
        }

        [Fact]
        public void CleanName_CutsLongNames()
        {
            DeviceRegistry.CleanName(new string('x', 200)).Should().HaveLength(DeviceRegistry.MaxNameLength);
        }

        [Theory]
        [InlineData("{ not json")]
        [InlineData("""{ "devices": [ { "name": "no id" } ] }""")]
        [InlineData("""{ "devices": [ { "id": "a", "tokenHash": "1" }, { "id": "a", "tokenHash": "2" } ] }""")]
        public void ABrokenFile_PairsNothing_AndIsNeverOverwritten(string content)
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(FilePath, content);
            var registry = NewRegistry();

            registry.All().Should().BeEmpty();
            registry.FileError.Should().Contain(FilePath);
            registry.Invoking(r => r.Add("Pixel 7")).Should().Throw<InvalidDataException>();
            registry.Invoking(r => r.Remove("a")).Should().Throw<InvalidDataException>();
            File.ReadAllText(FilePath).Should().Be(content);
        }

        [Fact]
        public void AnEmptyFile_IsLikeNoFile()
        {
            Directory.CreateDirectory(_folder);
            File.WriteAllText(FilePath, "  ");
            var registry = NewRegistry();

            registry.FileError.Should().BeNull();
            registry.Add("Pixel 7");
            registry.All().Should().HaveCount(1);
        }
    }
}
