using DeskDash.Core.Actions;
using DeskDash.Core.Catalog;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Data;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using DeskDash.Platform.Windows;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Workers;

namespace DeskDash.Server.Hosting;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the platform chosen by the "Platform" setting (--platform windows|fake). Default: windows.
    /// </summary>
    public static IServiceCollection AddPlatform(this IServiceCollection services, IConfiguration configuration)
    {
        var platform = configuration["Platform"] ?? "windows";
        return platform.ToLowerInvariant() switch
        {
            "windows" => services.AddWindowsPlatform(LibreHardwareMonitorDataUrl(configuration)),
            "fake" => services.AddFakePlatform(),
            _ => throw new InvalidOperationException($"Unknown platform '{platform}'. Use 'windows' or 'fake'."),
        };
    }

    /// <summary>
    /// "LibreHardwareMonitor": { "DataUrl": "http://localhost:8085/data.json" }: where the CPU temperature comes
    /// from without administrator rights. Missing: that default address; empty: turned off.
    /// </summary>
    private static Uri? LibreHardwareMonitorDataUrl(IConfiguration configuration)
    {
        var value = configuration["LibreHardwareMonitor:DataUrl"];
        if (value is null)
        {
            return LhmWebSensors.DefaultDataUrl;
        }

        if (value.Length == 0)
        {
            return null;
        }

        return Uri.TryCreate(value, UriKind.Absolute, out var url) && (url.Scheme == Uri.UriSchemeHttp || url.Scheme == Uri.UriSchemeHttps)
            ? url
            : throw new InvalidOperationException($"LibreHardwareMonitor:DataUrl must be an http(s) address, not '{value}'.");
    }

    /// <summary>
    /// Data store, providers, catalog and the collection worker. Thresholds come from the "Thresholds" section:
    /// { "cpu.usage": { "Warning": 80, "Critical": 95 } }.
    /// </summary>
    public static IServiceCollection AddDeskDashData(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(TimeProvider.System);

        services.AddSingleton<IDataProvider, SystemMetricsProvider>();
        services.AddSingleton<IDataProvider, AudioProvider>();

        services.AddSingleton<IDataStore>(sp =>
        {
            var thresholds = configuration.GetSection("Thresholds").Get<Dictionary<string, Threshold>>() ?? [];
            var store = new DataStore(sp.GetRequiredService<TimeProvider>(), thresholds);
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
        services.AddSingleton<ActionDispatcher>();

        // How long one GET /api/data keeps on-demand sources running: "Demand": { "HttpLeaseSeconds": 30 }.
        services.AddSingleton(sp =>
        {
            var seconds = configuration.GetValue<double?>("Demand:HttpLeaseSeconds");
            return new DemandTracker(sp.GetRequiredService<TimeProvider>(), seconds is { } s ? TimeSpan.FromSeconds(s) : null);
        });

        services.AddSingleton<CatalogService>();
        services.AddHostedService<DataCollectionWorker>();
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
