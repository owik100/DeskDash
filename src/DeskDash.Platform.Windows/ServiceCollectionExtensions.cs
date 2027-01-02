using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Apps;
using DeskDash.Platform.Windows.Audio;
using DeskDash.Platform.Windows.Disks;
using DeskDash.Platform.Windows.Hardware;
using DeskDash.Platform.Windows.Input;
using DeskDash.Platform.Windows.Media;
using DeskDash.Platform.Windows.Network;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DeskDash.Platform.Windows;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the Windows implementations of the Core platform interfaces.
    /// </summary>
    /// <param name="libreHardwareMonitorDataUrl">
    /// The data.json of the LibreHardwareMonitor app's web server, the CPU temperature source without
    /// administrator rights (usually <see cref="LhmWebSensors.DefaultDataUrl"/>); null turns it off. It can be
    /// changed later with <see cref="LhmWebSensors.SetDataUrl"/>.
    /// </param>
    public static IServiceCollection AddWindowsPlatform(this IServiceCollection services, Uri? libreHardwareMonitorDataUrl)
    {
        services.AddSingleton(sp =>
        {
            var sensors = new LhmWebSensors(
                libreHardwareMonitorDataUrl,
                sp.GetService<TimeProvider>() ?? TimeProvider.System,
                sp.GetRequiredService<ILogger<LhmWebSensors>>());

            // The first request starts now, so the state is known by the time the server has started.
            sensors.GetCpuTemperature();
            return sensors;
        });

        services.AddSingleton<IPlatformCapabilities>(sp => new WindowsPlatformCapabilities(
            WindowsElevation.IsElevated(),
            sp.GetRequiredService<LhmWebSensors>(),
            sp.GetRequiredService<WindowsSystemMetricsSource>().Gpus,
            sp.GetRequiredService<IAudioController>(),
            sp.GetRequiredService<IBatterySource>(),
            sp.GetRequiredService<IMicrophoneController>()));
        services.AddSingleton(sp => new WindowsSystemMetricsSource(
            sp.GetRequiredService<ILogger<WindowsSystemMetricsSource>>(),
            sp.GetRequiredService<LhmWebSensors>()));
        services.AddSingleton<ISystemMetricsSource>(sp => sp.GetRequiredService<WindowsSystemMetricsSource>());
        services.AddSingleton<INetworkSource, WindowsNetworkSource>();
        services.AddSingleton<IDiskSource, WindowsDiskSource>();
        services.AddSingleton<IBatterySource, Power.WindowsBatterySource>();
        services.AddSingleton<IPingSource>(_ => new SystemPingSource());
        services.AddSingleton<IAudioController, WindowsAudioController>();
        services.AddSingleton<IMicrophoneController, WindowsMicrophoneController>();
        services.AddSingleton<IMediaController, WindowsMediaController>();
        services.AddSingleton<IFolderOpener, WindowsFolderOpener>();
        services.AddSingleton<ILinkOpener, WindowsLinkOpener>();
        services.AddSingleton<IKeyboard, WindowsKeyboard>();
        services.AddSingleton<IMouse, WindowsMouse>();
        services.AddSingleton<IAppLauncher>(sp => new WindowsAppLauncher(sp.GetService<TimeProvider>() ?? TimeProvider.System));
        return services;
    }
}
