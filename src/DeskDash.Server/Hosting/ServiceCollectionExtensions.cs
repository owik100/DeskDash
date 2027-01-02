using DeskDash.Core.Actions;
using DeskDash.Core.Agents;
using DeskDash.Core.Apps;
using DeskDash.Core.Calendars;
using DeskDash.Core.Catalog;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Data;
using DeskDash.Core.Devices;
using DeskDash.Core.Feeds;
using DeskDash.Core.Channels;
using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Shortcuts;
using DeskDash.Core.Subscriptions;
using DeskDash.Modules.Obs;
using DeskDash.Modules.Online;
using DeskDash.Platform.Fake;
using DeskDash.Platform.Windows;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Usb;
using Microsoft.AspNetCore.Hosting.Server;
using DeskDash.Server.Workers;

namespace DeskDash.Server.Hosting;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the platform chosen by the "Platform" setting (--platform windows|fake). Default: windows. The fake one
    /// makes up the data from the internet too.
    /// </summary>
    public static IServiceCollection AddPlatform(this IServiceCollection services, IConfiguration configuration)
    {
        var platform = configuration["Platform"] ?? "windows";
        return platform.ToLowerInvariant() switch
        {
            "windows" => services.AddWindowsPlatform(DeskSettings.Read(configuration, DeskSettings.Defaults, out _).LibreHardwareMonitorDataUrl).AddOnlineSources().AddObs(),
            "fake" => services.AddFakePlatform(),
            _ => throw new InvalidOperationException($"Unknown platform '{platform}'. Use 'windows' or 'fake'."),
        };
    }

    /// <summary>
    /// Data store, providers, catalog and the collection worker. The widgets' warning and critical levels come from
    /// the dashboards (<see cref="AddDashboards"/>).
    /// </summary>
    public static IServiceCollection AddDeskDashData(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(TimeProvider.System);

        services.AddSingleton<IDataProvider, SystemMetricsProvider>();
        services.AddSingleton<IDataProvider, AudioProvider>();
        services.AddSingleton<IDataProvider, MicrophoneProvider>();
        services.AddSingleton(sp => new NetworkProvider(sp.GetRequiredService<INetworkSource>(), sp.GetRequiredService<TimeProvider>(),
            DeskSettings.Read(configuration, DeskSettings.Defaults, out _).NetworkAdapter));
        services.AddSingleton<IDataProvider>(sp => sp.GetRequiredService<NetworkProvider>());
        services.AddSingleton(sp => new PingProvider(sp.GetRequiredService<IPingSource>(), sp.GetRequiredService<TimeProvider>(),
            DeskSettings.Read(configuration, DeskSettings.Defaults, out _).PingHost));
        services.AddSingleton<IDataProvider>(sp => sp.GetRequiredService<PingProvider>());
        services.AddSingleton<IDataProvider>(sp => new DiskSpaceProvider(sp.GetRequiredService<IDiskSource>()));
        services.AddSingleton<IDataProvider>(sp => new DiskActivityProvider(sp.GetRequiredService<IDiskSource>()));
        services.AddSingleton<IDataProvider>(_ => new UptimeProvider());
        services.AddSingleton<IDataProvider>(sp => new BatteryProvider(sp.GetRequiredService<IBatterySource>()));
        services.AddSingleton<MediaArtCache>();
        services.AddSingleton<MediaSelection>();
        services.AddSingleton<IDataProvider, MediaProvider>();
        services.AddSingleton(sp => new AppList(sp.GetRequiredService<AppPaths>().AppsFile, sp.GetRequiredService<ILogger<AppList>>()));
        services.AddSingleton(sp => new AppIcons(sp.GetRequiredService<IAppLauncher>(), sp.GetRequiredService<AppPaths>().AppIconsDirectory));
        services.AddSingleton<IDataProvider, AppsProvider>();
        services.AddSingleton(sp => new ShortcutList(sp.GetRequiredService<AppPaths>().ShortcutsFile, sp.GetRequiredService<ILogger<ShortcutList>>()));
        services.AddSingleton<IDataProvider, ShortcutsProvider>();
        services.AddSingleton(sp => new ObsAccessStore(
            sp.GetRequiredService<AppPaths>().ObsFile,
            sp.GetRequiredService<ISecretProtector>(),
            sp.GetRequiredService<ILogger<ObsAccessStore>>()));
        services.AddSingleton<IDataProvider, ObsProvider>();
        services.AddSingleton<IDataProvider, AgentSessionsProvider>();
        services.AddSingleton(sp => new AgentAsks(sp.GetRequiredService<IDataStore>, sp.GetRequiredService<DemandTracker>(), sp.GetRequiredService<TimeProvider>(), sp.GetServices<IAgentAskSource>()));
        services.AddSingleton<IDataProvider, AgentAsksProvider>();
        services.AddSingleton<IDataProvider, ClaudeLimitsProvider>();
        services.AddSingleton<IDataProvider, CodexLimitsProvider>();
        services.AddSingleton<IDataProvider, OpenCodeLimitsProvider>();

        services.AddSingleton<IDataStore>(sp =>
        {
            var store = new DataStore(sp.GetRequiredService<TimeProvider>());
            foreach (var provider in sp.GetServices<IDataProvider>())
            {
                store.Register(provider.Keys);
            }

            return store;
        });

        services.AddSingleton<IActionHandler, SetVolumeAction>();
        services.AddSingleton<IActionHandler, SetMuteAction>();
        services.AddSingleton<IActionHandler, ToggleMuteAction>();
        services.AddSingleton<IActionHandler, SetDefaultDeviceAction>();
        services.AddSingleton<IActionHandler, MicSetVolumeAction>();
        services.AddSingleton<IActionHandler, MicSetMuteAction>();
        services.AddSingleton<IActionHandler, MicToggleMuteAction>();
        services.AddSingleton<IActionHandler, MicSetDefaultDeviceAction>();
        services.AddSingleton<IActionHandler, MediaPlayPauseAction>();
        services.AddSingleton<IActionHandler, MediaNextAction>();
        services.AddSingleton<IActionHandler, MediaPreviousAction>();
        services.AddSingleton<IActionHandler, MediaSeekAction>();
        services.AddSingleton<IActionHandler, MediaSetSourceAction>();
        services.AddSingleton<IActionHandler, MediaSetVolumeAction>();
        services.AddSingleton<IActionHandler, OpenArticleAction>();
        services.AddSingleton<IActionHandler, OpenAppAction>();
        services.AddSingleton<IActionHandler, PressShortcutAction>();
        services.AddSingleton<IActionHandler, ObsStreamAction>();
        services.AddSingleton<IActionHandler, ObsRecordAction>();
        services.AddSingleton<IActionHandler, ObsPauseAction>();
        services.AddSingleton<IActionHandler, ObsMuteAction>();
        services.AddSingleton<IActionHandler, ObsSceneAction>();
        services.AddSingleton<ActionDispatcher>();
        services.AddSingleton<Core.Input.MouseControl>();

        // How long one GET /api/data keeps on-demand sources running: "Demand": { "HttpLeaseSeconds": 30 }.
        services.AddSingleton(sp => new DemandTracker(
            sp.GetRequiredService<TimeProvider>(),
            TimeSpan.FromSeconds(DeskSettings.Read(configuration, DeskSettings.Defaults, out _).HttpLeaseSeconds)));

        // The LibreHardwareMonitor address and the lease change while running when settings.json does.
        services.AddSingleton<LiveSettings>();
        services.AddHostedService(sp => sp.GetRequiredService<LiveSettings>());

        services.AddSingleton<CatalogService>();
        services.AddHostedService<DataCollectionWorker>();
        services.AddSingleton<DataHistory>();
        services.AddHostedService<HistoryWorker>();
        services.AddSingleton<WeatherProvider>();
        services.AddHostedService<WatchedKeysWorker<WeatherProvider>>();
        services.AddSingleton<AirProvider>();
        services.AddHostedService<WatchedKeysWorker<AirProvider>>();
        services.AddSingleton<CurrencyProvider>();
        services.AddHostedService<WatchedKeysWorker<CurrencyProvider>>();
        services.AddSingleton<CoinProvider>();
        services.AddHostedService<WatchedKeysWorker<CoinProvider>>();
        services.AddSingleton<CoinYearProvider>();
        services.AddHostedService<WatchedKeysWorker<CoinYearProvider>>();
        services.AddSingleton(sp => new FeedList(sp.GetRequiredService<AppPaths>().FeedsFile, sp.GetRequiredService<ILogger<FeedList>>()));
        services.AddSingleton<FeedProvider>();
        services.AddHostedService<WatchedKeysWorker<FeedProvider>>();
        services.AddSingleton<ISecretProtector, UserSecrets>();
        services.AddSingleton(sp => new ChannelList(sp.GetRequiredService<AppPaths>().ChannelsFile, sp.GetRequiredService<ILogger<ChannelList>>()));
        services.AddSingleton(sp => new YouTubeKeyStore(
            sp.GetRequiredService<AppPaths>().YouTubeFile,
            sp.GetRequiredService<ISecretProtector>(),
            sp.GetRequiredService<ILogger<YouTubeKeyStore>>()));
        services.AddSingleton(sp => new TwitchTokenStore(
            sp.GetRequiredService<AppPaths>().TwitchFile,
            sp.GetRequiredService<ISecretProtector>(),
            sp.GetRequiredService<ILogger<TwitchTokenStore>>()));
        services.AddSingleton<ChannelProvider>();
        services.AddHostedService<WatchedKeysWorker<ChannelProvider>>();
        services.AddSingleton(sp => new CalendarList(
            sp.GetRequiredService<AppPaths>().CalendarsFile,
            sp.GetRequiredService<ISecretProtector>(),
            sp.GetRequiredService<ILogger<CalendarList>>()));
        services.AddSingleton<CalendarProvider>();
        services.AddHostedService<WatchedKeysWorker<CalendarProvider>>();
        return services;
    }

    /// <summary>
    /// Dashboards from a folder of JSON files: "dashboards" in the data folder. On the first run, when that folder
    /// doesn't exist yet, it gets a copy of the dashboards shipped with the server (its Dashboards folder).
    /// "Dashboards": { "Path": "..." } picks another folder (relative to the data folder) and copies nothing.
    /// </summary>
    public static IServiceCollection AddDashboards(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(sp =>
        {
            var paths = sp.GetRequiredService<AppPaths>();
            var logger = sp.GetRequiredService<ILogger<DashboardFolder>>();
            if (configuration["Dashboards:Path"] is { Length: > 0 } configured)
            {
                return new DashboardFolder(Path.Combine(paths.DataDirectory, configured), logger);
            }

            var shipped = Path.Combine(sp.GetRequiredService<IHostEnvironment>().ContentRootPath, "Dashboards");
            if (DefaultDashboards.CopyIfMissing(shipped, paths.DashboardsDirectory))
            {
                logger.LogInformation("First run: copied the default dashboards to {Path}", paths.DashboardsDirectory);
            }

            return new DashboardFolder(paths.DashboardsDirectory, logger);
        });

        // Tells the clients when a dashboard file changes, so the phone shows the new layout without a reload.
        services.AddHostedService<DashboardWatcher>();
        services.AddHostedService<CatalogWatcher>();
        return services;
    }

    /// <summary>Paired devices (devices.json in the data folder), the one-time pairing code and who a token belongs to.</summary>
    public static IServiceCollection AddDevices(this IServiceCollection services)
    {
        services.AddSingleton(sp => new DeviceRegistry(
            sp.GetRequiredService<AppPaths>().DevicesFile,
            sp.GetRequiredService<TimeProvider>(),
            sp.GetRequiredService<ILogger<DeviceRegistry>>()));
        services.AddSingleton<PairingCodes>();
        services.AddSingleton<ClientAccess>();
        // Needed while phones on USB are set up; read from the settings in use, so a broken settings.json keeps it.
        services.AddSingleton(sp => new AdminKey(
            sp.GetRequiredService<AppPaths>().AdminKeyFile,
            () => sp.GetRequiredService<LiveSettings>().Current.UsbAutoForward,
            sp.GetRequiredService<ILogger<AdminKey>>()));

        // Phones on a USB cable (adb reverse), when "Usb": { "AutoForward": true }; LiveSettings turns it on and off.
        services.AddSingleton<IAdb, Adb>();
        services.AddSingleton(sp =>
        {
            var server = sp.GetRequiredService<IServer>();
            // The HTTPS port: a phone on the cable connects encrypted too, with the same pinned certificate.
            return new UsbForwarder(sp.GetRequiredService<IAdb>(), () => ServerPort.ForPhones(server), sp.GetRequiredService<ILogger<UsbForwarder>>());
        });
        // Only to remove the forwards when the server stops.
        services.AddHostedService(sp => sp.GetRequiredService<UsbForwarder>());
        return services;
    }

    /// <summary>The SignalR hub /hubs/desk and the broadcaster that sends clients their subscribed keys.</summary>
    public static IServiceCollection AddDeskTransports(this IServiceCollection services)
    {
        services.AddSingleton<ConnectedClients>();
        services.AddSingleton<SignalRBroadcaster>();
        services.AddHostedService(sp => sp.GetRequiredService<SignalRBroadcaster>());
        return services;
    }
}
