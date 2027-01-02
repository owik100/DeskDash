using DeskDash.Core.Agents;
using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DeskDash.Modules.Online;

public static class ServiceCollectionExtensions
{
    /// <summary>Registers the services on the internet that the data comes from; none is asked until someone watches it.</summary>
    public static IServiceCollection AddOnlineSources(this IServiceCollection services)
    {
        services.AddSingleton<IWeatherSource>(_ => new OpenMeteoWeather());
        services.AddSingleton<ICurrencySource>(sp => new FrankfurterRates(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<ICoinSource>(sp => new CoinGeckoPrices(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<IFeedSource>(_ => new FeedReader());
        services.AddSingleton(sp =>
        {
            var key = sp.GetRequiredService<YouTubeKeyStore>();
            return new YouTubeChannels(() => key.Current);
        });
        services.AddSingleton<IChannelSource>(sp => sp.GetRequiredService<YouTubeChannels>());
        services.AddSingleton<IYouTubeKeyCheck>(sp => sp.GetRequiredService<YouTubeChannels>());
        services.AddSingleton(sp => new TwitchAccount(sp.GetRequiredService<TwitchTokenStore>(), sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<ILogger<TwitchAccount>>()));
        services.AddSingleton<ITwitchAccount>(sp => sp.GetRequiredService<TwitchAccount>());
        services.AddSingleton<IChannelSource>(sp => new TwitchChannels(sp.GetRequiredService<TwitchAccount>()));
        services.AddSingleton<ICalendarSource>(sp => new CalendarReader(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<IClaudeLimitsSource, ClaudeCodeLimits>();
        services.AddSingleton<ICodexLimitsSource, CodexLimits>();
        services.AddSingleton<IOpenCodeLimitsSource, OpenCodeLimits>();
        services.AddSingleton<IAgentSessionsSource>(sp => new ClaudeCodeSessions(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton(_ => new CodexServer(CodexServer.CodexFolder()));
        services.AddSingleton<IAgentSessionsSource>(sp => new CodexSessions(sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<CodexServer>()));
        services.AddSingleton<IAgentAskSource>(sp => new CodexAsks(sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<CodexServer>()));
        services.AddSingleton(sp => new OpenCodeServer(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<IAgentSessionsSource>(sp => new OpenCodeSessions(sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<OpenCodeServer>()));
        services.AddSingleton<IAgentAskSource>(sp => new OpenCodeAsks(sp.GetRequiredService<TimeProvider>(), sp.GetRequiredService<OpenCodeServer>()));
        services.AddSingleton<IAgentHook>(_ => new ClaudeCodeHook());
        return services;
    }
}
