using DeskDash.Core.Platform;
using Microsoft.Extensions.DependencyInjection;

namespace DeskDash.Modules.Online;

public static class ServiceCollectionExtensions
{
    /// <summary>Registers the services on the internet that the data comes from; none is asked until someone watches it.</summary>
    public static IServiceCollection AddOnlineSources(this IServiceCollection services)
    {
        services.AddSingleton<IWeatherSource>(_ => new OpenMeteoWeather());
        services.AddSingleton<IClaudeLimitsSource, ClaudeCodeLimits>();
        services.AddSingleton<ICodexLimitsSource, CodexLimits>();
        services.AddSingleton<IOpenCodeLimitsSource, OpenCodeLimits>();
        return services;
    }
}
