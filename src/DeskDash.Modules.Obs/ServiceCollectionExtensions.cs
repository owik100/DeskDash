using System.Diagnostics;
using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DeskDash.Modules.Obs;

public static class ServiceCollectionExtensions
{
    /// <summary>OBS on this computer; not connected to until a widget shows it.</summary>
    public static IServiceCollection AddObs(this IServiceCollection services) =>
        services.AddSingleton<IObsController>(sp => new ObsConnection(
            sp.GetRequiredService<ObsAccessStore>(), IsRunning, sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<ILogger<ObsConnection>>()));

    private static bool IsRunning()
    {
        var found = Process.GetProcessesByName("obs64").Concat(Process.GetProcessesByName("obs")).ToList();
        found.ForEach(process => process.Dispose());
        return found.Count > 0;
    }
}
