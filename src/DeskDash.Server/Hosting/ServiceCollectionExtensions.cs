using DeskDash.Core.Actions;
using DeskDash.Core.Catalog;
using DeskDash.Core.Data;
using DeskDash.Core.Providers;
using DeskDash.Platform.Fake;
using DeskDash.Platform.Windows;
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
            "windows" => services.AddWindowsPlatform(),
            "fake" => services.AddFakePlatform(),
            _ => throw new InvalidOperationException($"Unknown platform '{platform}'. Use 'windows' or 'fake'."),
        };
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

        services.AddSingleton<CatalogService>();
        services.AddHostedService<DataCollectionWorker>();
        return services;
    }
}
