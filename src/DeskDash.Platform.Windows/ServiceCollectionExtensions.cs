using DeskDash.Core.Services;
using DeskDash.Platform.Windows.Audio;
using DeskDash.Platform.Windows.Hardware;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Platform.Windows;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the Windows implementations of the platform services.
    /// </summary>
    public static IServiceCollection AddWindowsPlatform(this IServiceCollection services)
    {
        services.AddSingleton<ISystemMonitorService, SystemMonitorService>();
        services.AddSingleton<IAudioService, AudioService>();
        return services;
    }
}
