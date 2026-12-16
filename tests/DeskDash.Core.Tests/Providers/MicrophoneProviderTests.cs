using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class MicrophoneProviderTests
    {
        private readonly FakeMicrophoneController _mic = new();
        private readonly MicrophoneProvider _provider;
        private readonly DataStore _store = new(TimeProvider.System);

        public MicrophoneProviderTests()
        {
            _provider = new MicrophoneProvider(_mic);
            _store.Register(_provider.Keys);
        }

        [Fact]
        public void Keys_AreTheMicrophonesAndSetByItsActions()
        {
            _provider.Keys.Select(k => (k.Key, k.Type, k.SetBy)).Should().Equal(
                ("mic.volume", DataValueType.Number, "mic.setVolume"),
                ("mic.muted", DataValueType.Bool, "mic.setMute"),
                ("mic.device", DataValueType.Object, "mic.setDefaultDevice"),
                ("mic.devices", DataValueType.List, null));
            _provider.Keys.Should().OnlyContain(k => k.Feature == PlatformFeature.Microphone);
            _provider.Keys.Single(k => k.Key == "mic.volume").Unit.Should().Be("%");
            _provider.Keys.Single(k => k.Key == "mic.device").ChoicesKey.Should().Be("mic.devices");
        }

        [Fact]
        public void Collect_PublishesVolumeMuteAndDevices()
        {
            _mic.SetVolume(55);
            _mic.SetMute(true);

            _provider.Collect(_store);

            _store.Get("mic.volume")!.Value!.GetValue<double>().Should().Be(55);
            _store.Get("mic.muted")!.Value!.GetValue<bool>().Should().BeTrue();
            JsonNode.DeepEquals(_store.Get("mic.device")!.Value,
                    new JsonObject { ["id"] = "fake-mic", ["name"] = "Microphone (Fake Audio)" })
                .Should().BeTrue();
            _store.Get("mic.devices")!.Value!.AsArray().Select(d => d!["id"]!.GetValue<string>())
                .Should().Equal("fake-mic", "fake-headset");
        }

        [Fact]
        public void Collect_AfterSwitchingDevice_PublishesNewDefaultWithItsOwnMute()
        {
            _mic.SetMute(true);
            _mic.SetDefaultInputDevice("fake-headset");

            _provider.Collect(_store);

            _store.Get("mic.device")!.Value!["id"]!.GetValue<string>().Should().Be("fake-headset");
            _store.Get("mic.muted")!.Value!.GetValue<bool>().Should().BeFalse("Windows keeps mute for each microphone");
        }

        [Fact]
        public void Collect_WithoutMicrophone_PublishesNulls()
        {
            _mic.RemoveDefaultDevice();

            _provider.Collect(_store);

            _store.Get("mic.volume")!.Value.Should().BeNull();
            _store.Get("mic.muted")!.Value.Should().BeNull();
            _store.Get("mic.device")!.Value.Should().BeNull();
            _store.Get("mic.devices")!.Value!.AsArray().Should().HaveCount(2);
        }
    }
}
