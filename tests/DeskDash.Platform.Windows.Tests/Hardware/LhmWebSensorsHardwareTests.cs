using DeskDash.Platform.Windows.Hardware;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Hardware
{
    /// <summary>Reads the real LibreHardwareMonitor app, when it runs with its web server on the default port.</summary>
    [Trait("Category", "Hardware")]
    public class LhmWebSensorsHardwareTests
    {
        [Fact(Skip = HardwareEnvironment.SkipReason, SkipType = typeof(HardwareEnvironment), SkipWhen = nameof(HardwareEnvironment.IsCi))]
        public async Task RunningApp_GivesAPlausibleCpuTemperature()
        {
            using (var probe = new HttpClient { Timeout = TimeSpan.FromSeconds(2) })
            {
                try
                {
                    await probe.GetAsync(LhmWebSensors.DefaultDataUrl, TestContext.Current.CancellationToken);
                }
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
                {
                    Assert.Skip($"LibreHardwareMonitor web server not running at {LhmWebSensors.DefaultDataUrl}");
                }
            }

            using var sensors = new LhmWebSensors(LhmWebSensors.DefaultDataUrl, TimeProvider.System, NullLogger<LhmWebSensors>.Instance);
            await sensors.RefreshAsync();

            sensors.GetCpuTemperature().Should().NotBeNull().And.BeInRange(1, 120);
        }
    }
}
