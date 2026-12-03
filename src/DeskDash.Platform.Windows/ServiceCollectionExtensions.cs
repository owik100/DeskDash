using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Audio;
using DeskDash.Platform.Windows.Hardware;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Platform.Windows;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the Windows implementations of the Core platform interfaces.
    /// </summary>
    public static IServiceCollection AddWindowsPlatform(this IServiceCollection services)
    {
        services.AddSingleton<IPlatformCapabilities>(new WindowsPlatformCapabilities(WindowsElevation.IsElevated()));
        services.AddSingleton<ISystemMetricsSource, WindowsSystemMetricsSource>();
        services.AddSingleton<IAudioController, WindowsAudioController>();
        return services;
    }
}
