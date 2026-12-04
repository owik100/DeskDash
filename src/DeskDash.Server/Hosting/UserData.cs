using DeskDash.Core.Settings;
using Microsoft.Extensions.Configuration.Json;

namespace DeskDash.Server.Hosting;

/// <summary>The user's data folder, its settings.json and the address the server listens on.</summary>
public static class UserData
{
    public const int DefaultPort = 5267;

    /// <summary>
    /// The data folder comes from "DataDir" (--datadir C:\somewhere), default <see cref="AppPaths.DefaultDataDirectory"/>.
    /// Its settings.json becomes a configuration layer; later wins: appsettings.json, settings.json, environment
    /// variables, command line. The address comes from "Server" unless --urls or ASPNETCORE_URLS give one.
    /// A settings.json that is not valid JSON doesn't stop the server: it is left out (defaults apply) and reported
    /// by <see cref="LiveSettings"/>; a change to the file is read again while the server runs.
    /// </summary>
    public static AppPaths AddUserData(this WebApplicationBuilder builder, string[] args)
    {
        var configured = builder.Configuration["DataDir"];
        var paths = new AppPaths(Path.GetFullPath(configured is { Length: > 0 } ? configured : AppPaths.DefaultDataDirectory()));
        Directory.CreateDirectory(paths.DataDirectory);

        var source = new JsonConfigurationSource
        {
            Path = paths.SettingsFile,
            Optional = true,
            ReloadOnChange = true,
            // Without this a broken file stops the server at startup, or throws on a file-watcher thread later.
            OnLoadException = context => context.Ignore = true,
        };
        source.ResolveFileProvider();
        ((IConfigurationBuilder)builder.Configuration).Add(source);
        builder.Configuration.AddEnvironmentVariables();
        builder.Configuration.AddCommandLine(args);

        var store = new SettingsStore(paths.SettingsFile);
        builder.Services.AddSingleton(paths);
        builder.Services.AddSingleton(store);
        builder.Services.AddSingleton(new SettingsFile(source, store));

        var settings = DeskSettings.Read(builder.Configuration, DeskSettings.Defaults, out _);
        var urls = builder.Configuration["urls"];
        builder.Services.AddSingleton(new ListenSettings(settings.Port, string.IsNullOrEmpty(urls) ? null : urls));
        if (string.IsNullOrEmpty(urls))
        {
            builder.WebHost.UseUrls(ListenAddress(builder.Configuration));
        }

        return paths;
    }

    /// <summary>
    /// "Server": { "Port": 5267 }. The server listens on every network card (http://0.0.0.0:5267), so phones on the
    /// same Wi-Fi reach it. A port that can't be used gives <see cref="DefaultPort"/>; it is logged at startup.
    /// </summary>
    public static string ListenAddress(IConfiguration configuration)
    {
        var settings = DeskSettings.Read(configuration, DeskSettings.Defaults, out _);
        return $"http://0.0.0.0:{settings.Port}";
    }
}
