using System.Net;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    /// <summary>A clock that only moves when the test says so.</summary>
    public sealed class ManualTimeProvider : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 3, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;

        public void Advance(TimeSpan by) => Now += by;
    }

    /// <summary>Stands in for the LibreHardwareMonitor web server: answers with <see cref="Respond"/> and counts requests.</summary>
    public sealed class FakeLhmServer : HttpMessageHandler
    {
        private int _requests;

        public Func<HttpResponseMessage> Respond { get; set; } = () => Json(LhmSamples.IntelPolish);

        public int Requests => Volatile.Read(ref _requests);

        /// <summary>Address of the last request.</summary>
        public Uri? LastUrl { get; private set; }

        /// <summary>Awaited before answering, to hold an answer back.</summary>
        public Func<Task>? Delay { get; set; }

        public static HttpResponseMessage Json(string json) =>
            new(HttpStatusCode.OK) { Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json") };

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _requests);
            LastUrl = request.RequestUri;
            var respond = Respond;
            if (Delay is { } delay)
            {
                await delay();
            }

            return respond();
        }
    }

    public sealed class LhmWebSensorsTests : IDisposable
    {
        private readonly ManualTimeProvider _time = new();
        private readonly FakeLhmServer _server = new();
        private readonly LhmWebSensors _sensors;

        public LhmWebSensorsTests()
        {
            _sensors = new LhmWebSensors(LhmWebSensors.DefaultDataUrl, _time, NullLogger<LhmWebSensors>.Instance, _server);
        }

        public void Dispose() => _sensors.Dispose();

        [Fact]
        public async Task AfterARead_GivesTheCpuTemperature()
        {
            await _sensors.RefreshAsync();

            _sensors.HasCpuTemperature.Should().BeTrue();
            _sensors.GetCpuTemperature().Should().Be(24.0);
        }

        [Fact]
        public async Task AfterARead_GivesTheCpuPower_WhichExpiresWithTheTemperature()
        {
            _sensors.HasCpuPower.Should().BeFalse();

            await _sensors.RefreshAsync();
            _sensors.HasCpuPower.Should().BeTrue();
            _sensors.GetCpuPower().Should().Be(5.9);

            _server.Respond = () => throw new HttpRequestException("Connection refused");
            _time.Advance(LhmWebSensors.MaxAge + TimeSpan.FromSeconds(1));
            _sensors.GetCpuPower().Should().BeNull();
        }

        [Fact]
        public async Task CpuPower_IsNotTrusted_WhenTheAppHasNoCpuTemperature()
        {
            // The app's driver didn't load: temperatures are "-" and the power sensors read 0 W, not the CPU's power.
            _server.Respond = () => FakeLhmServer.Json("""
                {"Text":"Sensor","Children":[
                 {"Text":"CPU","HardwareId":"/intelcpu/0","Children":[
                  {"Text":"CPU Package","Value":"0,0 W","SensorId":"/intelcpu/0/power/0","Type":"Power","Children":[]},
                  {"Text":"CPU Package","Value":"-","SensorId":"/intelcpu/0/temperature/16","Type":"Temperature","Children":[]}]}]}
                """);

            await _sensors.RefreshAsync();

            _sensors.GetCpuPower().Should().BeNull();
            _sensors.HasCpuTemperature.Should().BeFalse();
        }

        [Fact]
        public async Task Capabilities_CpuPower_NeedsTheSameSetup_AndIsAvailableWhileTheWebServerGivesIt()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: false, _sensors);

            var before = capabilities.GetStatus(PlatformFeature.CpuPower);
            before.State.Should().Be(CapabilityState.NeedsSetup);
            before.Steps.Should().Contain(s => s.Contains("Remote Web Server"));

            await _sensors.RefreshAsync();
            capabilities.GetStatus(PlatformFeature.CpuPower).Should().Be(CapabilityStatus.Available);
            new WindowsPlatformCapabilities(isElevated: true).GetStatus(PlatformFeature.CpuPower).Should().Be(CapabilityStatus.Available);
        }

        [Fact]
        public async Task CpuFan_IsTheChosenFansSpeed_AndTheFansAreListed()
        {
            _server.Respond = () => FakeLhmServer.Json(LhmSamples.BoardFans);
            await _sensors.RefreshAsync();

            _sensors.GetCpuFan().Should().BeNull("generic names, nothing chosen");
            _sensors.GetFans().Select(f => f.Name).Should().Equal("Fan #1", "Fan #2", "Fan #5", "Fan #6");

            _sensors.SetCpuFan("/lpc/it8689e/0/fan/4");
            _sensors.GetCpuFan().Should().Be(696);

            _server.Respond = () => throw new HttpRequestException("Connection refused");
            _time.Advance(LhmWebSensors.MaxAge + TimeSpan.FromSeconds(1));
            _sensors.GetCpuFan().Should().BeNull();
            _sensors.GetFans().Should().BeEmpty();
        }

        [Fact]
        public async Task Capabilities_CpuFan_SaysWhatIsMissing()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: true, _sensors);

            var noApp = capabilities.GetStatus(PlatformFeature.CpuFan);
            noApp.State.Should().Be(CapabilityState.NeedsSetup, "administrator rights don't help: the fans come from the app");
            noApp.Steps.Should().Contain(s => s.Contains("Remote Web Server")).And.NotContain(s => s.StartsWith("Run DeskDash as administrator"));

            _server.Respond = () => FakeLhmServer.Json(LhmSamples.BoardFans);
            await _sensors.RefreshAsync();
            var notChosen = capabilities.GetStatus(PlatformFeature.CpuFan);
            notChosen.State.Should().Be(CapabilityState.NeedsSetup);
            notChosen.Reason.Should().Contain("Choose which fan is the CPU's");
            notChosen.Steps.Should().Contain(s => s.Contains("speeds up with the CPU temperature"), "how to be sure");

            _sensors.SetCpuFan("/lpc/it8689e/0/fan/0");
            capabilities.GetStatus(PlatformFeature.CpuFan).Should().Be(CapabilityStatus.Available);

            // The chosen fan gone (a LibreHardwareMonitor update, a BIOS change): say so, not "choose" as if never chosen.
            _sensors.SetCpuFan("/lpc/it8689e/0/fan/3");
            var gone = capabilities.GetStatus(PlatformFeature.CpuFan);
            gone.State.Should().Be(CapabilityState.NeedsSetup);
            gone.Reason.Should().Be("The chosen CPU fan (/lpc/it8689e/0/fan/3) is no longer reported by LibreHardwareMonitor: choose it again");
            _sensors.SetCpuFan("/lpc/it8689e/0/fan/0");

            _server.Respond = () => FakeLhmServer.Json(LhmSamples.IntelPolish);
            _time.Advance(LhmWebSensors.RefreshInterval);
            await _sensors.RefreshAsync();
            capabilities.GetStatus(PlatformFeature.CpuFan).Should().Be(CapabilityStatus.Unsupported("LibreHardwareMonitor reports no fans on this motherboard"));
        }

        [Fact]
        public async Task Capabilities_CpuPower_IsUnsupported_WhenTheAppWorksButReportsNoCpuPower()
        {
            // Set up and working (the temperature comes), but this CPU has no power sensor: no steps to follow.
            _server.Respond = () => FakeLhmServer.Json(LhmSamples.AmdEnglish);
            await _sensors.RefreshAsync();

            new WindowsPlatformCapabilities(isElevated: false, _sensors).GetStatus(PlatformFeature.CpuPower)
                .Should().Be(CapabilityStatus.Unsupported("LibreHardwareMonitor reports no power for this CPU"));
        }

        [Fact]
        public void BeforeTheFirstAnswer_HasNoValue()
        {
            _sensors.HasCpuTemperature.Should().BeFalse();
        }

        [Fact]
        public async Task ValueExpires_WhenTheAppIsClosed()
        {
            await _sensors.RefreshAsync();
            _server.Respond = () => throw new HttpRequestException("Connection refused");

            // One failed read keeps the last value...
            _time.Advance(TimeSpan.FromSeconds(3));
            await _sensors.RefreshAsync();
            _sensors.HasCpuTemperature.Should().BeTrue();

            // ...until it is older than MaxAge.
            _time.Advance(LhmWebSensors.MaxAge);
            _sensors.HasCpuTemperature.Should().BeFalse();
            _sensors.GetCpuTemperature().Should().BeNull();
        }

        [Fact]
        public async Task ServerNotRunning_IsNoValue_NotAnError()
        {
            _server.Respond = () => throw new HttpRequestException("Connection refused");

            await _sensors.RefreshAsync();

            _sensors.GetCpuTemperature().Should().BeNull();
        }

        [Fact]
        public async Task SomethingElseOnThePort_IsNoValue()
        {
            _server.Respond = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>Hello</html>") };
            await _sensors.RefreshAsync();
            _sensors.HasCpuTemperature.Should().BeFalse();

            _server.Respond = () => new HttpResponseMessage(HttpStatusCode.NotFound);
            await _sensors.RefreshAsync();
            _sensors.HasCpuTemperature.Should().BeFalse();
        }

        [Fact]
        public async Task GetCpuTemperature_AsksAtMostOncePerRefreshInterval()
        {
            _sensors.GetCpuTemperature(); // starts the first request in the background
            await WaitUntilAsync(() => _sensors.HasCpuTemperature);

            for (var i = 0; i < 5; i++)
            {
                _sensors.GetCpuTemperature().Should().Be(24.0);
            }

            _server.Requests.Should().Be(1);

            _time.Advance(LhmWebSensors.RefreshInterval);
            _server.Respond = () => FakeLhmServer.Json(LhmSamples.AmdEnglish);
            _sensors.GetCpuTemperature();
            await WaitUntilAsync(() => _sensors.GetCpuTemperature() == 61.5);

            _server.Requests.Should().Be(2);
        }

        [Fact]
        public async Task Capabilities_CpuTemperatureIsAvailable_WhileTheWebServerGivesIt()
        {
            var capabilities = new WindowsPlatformCapabilities(isElevated: false, _sensors);

            var before = capabilities.GetStatus(PlatformFeature.CpuTemperature);
            before.State.Should().Be(CapabilityState.NeedsSetup);
            before.Reason.Should().Contain("LibreHardwareMonitor").And.Contain("8085").And.NotContain("DeskDash as administrator", "running DeskDash as administrator isn't suggested");
            before.Steps.Should().Contain(s => s.Contains("Remote Web Server") && s.Contains("8085"), "the steps say how to set it up");
            before.Steps.Should().Contain(s => s.Contains("https://github.com/LibreHardwareMonitor"));
            before.Steps![0].Should().StartWith("Download LibreHardwareMonitor");
            before.Steps.Should().NotContain(s => s.Contains("DeskDash as administrator"));

            await _sensors.RefreshAsync();
            capabilities.GetStatus(PlatformFeature.CpuTemperature).Should().Be(CapabilityStatus.Available);

            _time.Advance(LhmWebSensors.MaxAge + TimeSpan.FromSeconds(1));
            capabilities.GetStatus(PlatformFeature.CpuTemperature).State.Should().Be(CapabilityState.NeedsSetup);
        }

        [Fact]
        public async Task TurnedOff_ForgetsTheValue_AndMakesNoRequests()
        {
            await _sensors.RefreshAsync();

            _sensors.SetDataUrl(null);
            _time.Advance(LhmWebSensors.RefreshInterval);

            _sensors.GetCpuTemperature().Should().BeNull();
            await _sensors.RefreshAsync();
            _server.Requests.Should().Be(1);
            _sensors.DataUrl.Should().BeNull();
            new WindowsPlatformCapabilities(isElevated: false, _sensors).GetStatus(PlatformFeature.CpuTemperature)
                .Reason.Should().Contain("LibreHardwareMonitor").And.Contain("settings");
        }

        [Fact]
        public async Task StartedTurnedOff_AsksOnceAnAddressIsSet()
        {
            using var sensors = new LhmWebSensors(null, _time, NullLogger<LhmWebSensors>.Instance, _server);
            sensors.GetCpuTemperature().Should().BeNull();
            _server.Requests.Should().Be(0);

            var address = new Uri("http://localhost:9000/data.json");
            sensors.SetDataUrl(address);
            await sensors.RefreshAsync();

            _server.LastUrl.Should().Be(address);
            sensors.GetCpuTemperature().Should().Be(24.0);
        }

        [Fact]
        public async Task NewAddress_IsAskedAtOnce_AndAnAnswerFromTheOldOneIsIgnored()
        {
            var held = new TaskCompletionSource();
            _server.Delay = () => held.Task;
            var oldRequest = _sensors.RefreshAsync(); // to the default address, held back

            var address = new Uri("http://localhost:9000/data.json");
            _sensors.SetDataUrl(address);
            _server.Delay = null;
            _server.Respond = () => FakeLhmServer.Json(LhmSamples.AmdEnglish);
            await _sensors.RefreshAsync();
            _sensors.GetCpuTemperature().Should().Be(61.5);
            _server.LastUrl.Should().Be(address);

            held.SetResult(); // the old address answers late with the Intel sample (24 °C)
            await oldRequest;

            _sensors.GetCpuTemperature().Should().Be(61.5);
        }

        private static async Task WaitUntilAsync(Func<bool> condition)
        {
            var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(5);
            while (!condition())
            {
                if (DateTime.UtcNow > deadline)
                {
                    throw new TimeoutException("Condition not met within 5 s");
                }

                await Task.Delay(10, TestContext.Current.CancellationToken);
            }
        }
    }
}
