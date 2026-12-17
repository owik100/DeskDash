using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows;
using DeskDash.Platform.Windows.Hardware;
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
        [InlineData(PlatformFeature.Microphone)]
        [InlineData(PlatformFeature.Network)]
        [InlineData(PlatformFeature.Disks)]
        [InlineData(PlatformFeature.Media)]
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
            status.Reason.Should().Contain("LibreHardwareMonitor").And.NotContain("administrator", "running DeskDash as administrator isn't suggested");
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
        public void Gpu_FollowsWhatTheCardsReport()
        {
            var nvidiaAndIntel = new WindowsPlatformCapabilities(false, gpus: [new("RTX", true, true, Memory: true), new("Intel UHD", true, false)]);
            nvidiaAndIntel.GetStatus(PlatformFeature.GpuMemory).Should().Be(CapabilityStatus.Available);
            new WindowsPlatformCapabilities(false, gpus: [new("RTX 4070", true, true, Power: true, Fan: true)]).GetStatus(PlatformFeature.GpuPower)
                .Should().Be(CapabilityStatus.Available);
            new WindowsPlatformCapabilities(false, gpus: [new("RTX 4060", true, true, Fan: true)]).GetStatus(PlatformFeature.GpuPower)
                .Should().Match<CapabilityStatus>(s => s.State == CapabilityState.Unsupported && s.Reason!.Contains("power draw"));
            new WindowsPlatformCapabilities(false, gpus: [new("RTX 4060", true, true, Fan: true)]).GetStatus(PlatformFeature.GpuFan)
                .Should().Be(CapabilityStatus.Available);
            nvidiaAndIntel.GetStatus(PlatformFeature.GpuUsage).Should().Be(CapabilityStatus.Available);
            nvidiaAndIntel.GetStatus(PlatformFeature.GpuTemperature).Should().Be(CapabilityStatus.Available);

            var intelOnly = new WindowsPlatformCapabilities(false, gpus: [new("Intel UHD", true, false)]);
            intelOnly.GetStatus(PlatformFeature.GpuUsage).Should().Be(CapabilityStatus.Available);
            intelOnly.GetStatus(PlatformFeature.GpuTemperature).Should().Match<CapabilityStatus>(s =>
                s.State == CapabilityState.Unsupported && s.Reason!.Contains("temperature sensor"));
            intelOnly.GetStatus(PlatformFeature.GpuMemory).Should().Match<CapabilityStatus>(s =>
                s.State == CapabilityState.Unsupported && s.Reason!.Contains("memory of its own"));
            intelOnly.GetStatus(PlatformFeature.GpuFan).Should().Match<CapabilityStatus>(s =>
                s.State == CapabilityState.Unsupported && s.Reason!.Contains("fan"));

            var none = new WindowsPlatformCapabilities(false, gpus: []);
            none.GetStatus(PlatformFeature.GpuUsage).Should().Be(CapabilityStatus.Unsupported("No graphics card found"));
            none.GetStatus(PlatformFeature.GpuTemperature).Should().Be(CapabilityStatus.Unsupported("No graphics card found"));
        }

        [Fact]
        public void Audio_NeedsAnOutputDevice()
        {
            var audio = new StubAudio();
            new WindowsPlatformCapabilities(false, audio: audio).GetStatus(PlatformFeature.AudioVolume).Should().Be(CapabilityStatus.Available);

            audio.Default = null;
            var capabilities = new WindowsPlatformCapabilities(false, audio: audio);
            foreach (var feature in new[] { PlatformFeature.AudioVolume, PlatformFeature.AudioOutputSwitch })
            {
                var status = capabilities.GetStatus(feature);
                status.State.Should().Be(CapabilityState.NeedsSetup);
                status.Reason.Should().Be("No audio output device");
                status.Steps.Should().ContainSingle().Which.Should().Contain("headphones");
            }

            audio.Failure = new COMException("device gone");
            new WindowsPlatformCapabilities(false, audio: audio).GetStatus(PlatformFeature.AudioVolume)
                .Should().Be(CapabilityStatus.Available, "a failed look does not block audio");
        }

        [Fact]
        public void Audio_IsLookedAtOnceASecond()
        {
            var audio = new StubAudio();
            var capabilities = new WindowsPlatformCapabilities(false, audio: audio);

            for (var i = 0; i < 8; i++)
            {
                capabilities.GetStatus(i % 2 == 0 ? PlatformFeature.AudioVolume : PlatformFeature.AudioOutputSwitch);
            }

            audio.Looks.Should().Be(1);
        }

        [Fact]
        public void Microphone_NeedsOne()
        {
            var mic = new StubMicrophone();
            new WindowsPlatformCapabilities(false, microphone: mic).GetStatus(PlatformFeature.Microphone).Should().Be(CapabilityStatus.Available);

            mic.Default = null;
            var status = new WindowsPlatformCapabilities(false, microphone: mic).GetStatus(PlatformFeature.Microphone);
            status.State.Should().Be(CapabilityState.NeedsSetup);
            status.Reason.Should().Be("No microphone");
            status.Steps.Should().ContainSingle().Which.Should().Contain("headset");

            mic.Failure = new COMException("device gone");
            new WindowsPlatformCapabilities(false, microphone: mic).GetStatus(PlatformFeature.Microphone)
                .Should().Be(CapabilityStatus.Available, "a failed look does not block the microphone");
        }

        [Fact]
        public void Microphone_IsLookedAtOnceASecond_ApartFromTheOutput()
        {
            var audio = new StubAudio();
            var mic = new StubMicrophone { Default = null };
            var capabilities = new WindowsPlatformCapabilities(false, audio: audio, microphone: mic);

            for (var i = 0; i < 8; i++)
            {
                capabilities.GetStatus(PlatformFeature.Microphone).State.Should().Be(CapabilityState.NeedsSetup);
                capabilities.GetStatus(PlatformFeature.AudioVolume).State.Should().Be(CapabilityState.Available);
            }

            mic.Looks.Should().Be(1);
            audio.Looks.Should().Be(1);
        }

        [Fact]
        public void ReportsPlatformAndElevation()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: true);

            capabilities.Platform.Should().Be("windows");
            capabilities.IsElevated.Should().BeTrue();
        }

        private sealed class StubMicrophone : IMicrophoneController
        {
            public AudioDevice? Default { get; set; } = new("mic", "Microphone", true);

            public Exception? Failure { get; set; }

            public int Looks { get; private set; }

            public AudioDevice? GetDefaultInputDevice()
            {
                Looks++;
                return Failure is { } failure ? throw failure : Default;
            }

            public IReadOnlyList<AudioDevice> GetInputDevices() => Default is { } d ? [d] : [];

            public AudioVolume? GetVolume() => throw new NotSupportedException();

            public void SetVolume(int level) => throw new NotSupportedException();

            public void SetMute(bool muted) => throw new NotSupportedException();

            public void SetDefaultInputDevice(string deviceId) => throw new NotSupportedException();
        }

        private sealed class StubAudio : IAudioController
        {
            public AudioDevice? Default { get; set; } = new("id", "Speakers", true);

            public Exception? Failure { get; set; }

            public int Looks { get; private set; }

            public AudioDevice? GetDefaultOutputDevice()
            {
                Looks++;
                return Failure is { } failure ? throw failure : Default;
            }

            public IReadOnlyList<AudioDevice> GetOutputDevices() => Default is { } d ? [d] : [];

            public AudioVolume? GetVolume() => throw new NotSupportedException();

            public void SetVolume(int level) => throw new NotSupportedException();

            public void SetMute(bool muted) => throw new NotSupportedException();

            public void SetDefaultOutputDevice(string deviceId) => throw new NotSupportedException();
        }
    }
}
