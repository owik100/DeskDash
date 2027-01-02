using DeskDash.Core.Agents;
using DeskDash.Core.Platform;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Platform.Fake;

public static class ServiceCollectionExtensions
{
    /// <summary>Registers the fake platform: made-up metrics and in-memory audio, no hardware or admin rights needed.</summary>
    public static IServiceCollection AddFakePlatform(this IServiceCollection services)
    {
        services.AddSingleton<FakeSystemMetricsSource>(sp => new FakeSystemMetricsSource(TimeProvider.System));
        services.AddSingleton<ISystemMetricsSource>(sp => sp.GetRequiredService<FakeSystemMetricsSource>());
        services.AddSingleton<FakeNetworkSource>(sp => new FakeNetworkSource(TimeProvider.System));
        services.AddSingleton<INetworkSource>(sp => sp.GetRequiredService<FakeNetworkSource>());
        services.AddSingleton<FakeDiskSource>(sp => new FakeDiskSource(TimeProvider.System));
        services.AddSingleton<IDiskSource>(sp => sp.GetRequiredService<FakeDiskSource>());
        services.AddSingleton<FakeBatterySource>(sp => new FakeBatterySource(TimeProvider.System));
        services.AddSingleton<IBatterySource>(sp => sp.GetRequiredService<FakeBatterySource>());
        services.AddSingleton<FakePingSource>(sp => new FakePingSource(TimeProvider.System));
        services.AddSingleton<IPingSource>(sp => sp.GetRequiredService<FakePingSource>());
        services.AddSingleton<FakeWeatherSource>(sp => new FakeWeatherSource(TimeProvider.System));
        services.AddSingleton<IWeatherSource>(sp => sp.GetRequiredService<FakeWeatherSource>());
        services.AddSingleton<FakeRatesSource>(sp => new FakeRatesSource(TimeProvider.System));
        services.AddSingleton<ICurrencySource>(sp => sp.GetRequiredService<FakeRatesSource>());
        services.AddSingleton<ICoinSource>(sp => sp.GetRequiredService<FakeRatesSource>());
        services.AddSingleton<FakeCalendarSource>(sp => new FakeCalendarSource(TimeProvider.System));
        services.AddSingleton<ICalendarSource>(sp => sp.GetRequiredService<FakeCalendarSource>());
        services.AddSingleton<FakeFeedSource>(sp => new FakeFeedSource(TimeProvider.System));
        services.AddSingleton<IFeedSource>(sp => sp.GetRequiredService<FakeFeedSource>());
        services.AddSingleton<FakeChannelSource>(sp => new FakeChannelSource(TimeProvider.System));
        services.AddSingleton<IChannelSource>(sp => sp.GetRequiredService<FakeChannelSource>());
        services.AddSingleton<IYouTubeKeyCheck>(sp => sp.GetRequiredService<FakeChannelSource>());
        services.AddSingleton<IChannelSource>(_ => new FakeChannelSource(TimeProvider.System, FakeChannelSource.Twitch));
        services.AddSingleton<FakeTwitchAccount>();
        services.AddSingleton<ITwitchAccount>(sp => sp.GetRequiredService<FakeTwitchAccount>());
        services.AddSingleton<FakeAgentSessionsSource>(sp => new FakeAgentSessionsSource(TimeProvider.System));
        services.AddSingleton<IAgentSessionsSource>(sp => sp.GetRequiredService<FakeAgentSessionsSource>());
        services.AddSingleton<FakeAgentHook>();
        services.AddSingleton<IAgentHook>(sp => sp.GetRequiredService<FakeAgentHook>());
        services.AddSingleton<FakeClaudeLimitsSource>(sp => new FakeClaudeLimitsSource(TimeProvider.System));
        services.AddSingleton<IClaudeLimitsSource>(sp => sp.GetRequiredService<FakeClaudeLimitsSource>());
        services.AddSingleton<FakeCodexLimitsSource>(sp => new FakeCodexLimitsSource(TimeProvider.System));
        services.AddSingleton<ICodexLimitsSource>(sp => sp.GetRequiredService<FakeCodexLimitsSource>());
        services.AddSingleton<FakeOpenCodeLimitsSource>(sp => new FakeOpenCodeLimitsSource(TimeProvider.System));
        services.AddSingleton<IOpenCodeLimitsSource>(sp => sp.GetRequiredService<FakeOpenCodeLimitsSource>());
        services.AddSingleton<FakeAudioController>();
        services.AddSingleton<IAudioController>(sp => sp.GetRequiredService<FakeAudioController>());
        services.AddSingleton<FakeMicrophoneController>();
        services.AddSingleton<IMicrophoneController>(sp => sp.GetRequiredService<FakeMicrophoneController>());
        services.AddSingleton<FakeMediaController>(sp => new FakeMediaController(TimeProvider.System));
        services.AddSingleton<IMediaController>(sp => sp.GetRequiredService<FakeMediaController>());
        services.AddSingleton<FakePlatformCapabilities>();
        services.AddSingleton<IPlatformCapabilities>(sp => sp.GetRequiredService<FakePlatformCapabilities>());
        services.AddSingleton<FakeLinkOpener>();
        services.AddSingleton<ILinkOpener>(sp => sp.GetRequiredService<FakeLinkOpener>());
        services.AddSingleton<FakeAppLauncher>();
        services.AddSingleton<IAppLauncher>(sp => sp.GetRequiredService<FakeAppLauncher>());
        services.AddSingleton<FakeKeyboard>();
        services.AddSingleton<IKeyboard>(sp => sp.GetRequiredService<FakeKeyboard>());
        services.AddSingleton<FakeMouse>();
        services.AddSingleton<IMouse>(sp => sp.GetRequiredService<FakeMouse>());
        services.AddSingleton<FakeObsController>(sp => new FakeObsController(TimeProvider.System));
        services.AddSingleton<IObsController>(sp => sp.GetRequiredService<FakeObsController>());
        services.AddSingleton<FakeFolderOpener>();
        services.AddSingleton<IFolderOpener>(sp => sp.GetRequiredService<FakeFolderOpener>());
        return services;
    }
}
