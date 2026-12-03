using DeskDash.Core.Platform;
using DeskDash.Platform.Windows;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests
{
    public class WindowsPlatformCapabilitiesTests
    {
        [Theory]
        [InlineData(PlatformFeature.CpuUsage)]
        [InlineData(PlatformFeature.RamUsage)]
        [InlineData(PlatformFeature.GpuUsage)]
        [InlineData(PlatformFeature.GpuTemperature)]
        [InlineData(PlatformFeature.AudioVolume)]
        [InlineData(PlatformFeature.AudioOutputSwitch)]
        public void FeaturesWithoutAdmin_AreAlwaysAvailable(PlatformFeature feature)
        {
            new WindowsPlatformCapabilities(isElevated: false).GetStatus(feature).State
                .Should().Be(CapabilityState.Available);
        }

        [Fact]
        public void CpuTemperature_NeedsSetupWithoutAdmin()
        {
            var status = new WindowsPlatformCapabilities(isElevated: false).GetStatus(PlatformFeature.CpuTemperature);

            status.State.Should().Be(CapabilityState.NeedsSetup);
            status.Reason.Should().Contain("administrator");
        }

        [Fact]
        public void CpuTemperature_IsAvailableWithAdmin()
        {
            new WindowsPlatformCapabilities(isElevated: true).GetStatus(PlatformFeature.CpuTemperature)
                .Should().Be(CapabilityStatus.Available);
        }

        [Fact]
        public void EveryFeatureHasAKnownState()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: false);

            foreach (var feature in Enum.GetValues<PlatformFeature>())
            {
                capabilities.GetStatus(feature).State.Should().NotBe(CapabilityState.Unsupported, $"{feature} is handled on Windows");
            }
        }

        [Fact]
        public void ReportsPlatformAndElevation()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: true);

            capabilities.Platform.Should().Be("windows");
            capabilities.IsElevated.Should().BeTrue();
        }
    }
}
