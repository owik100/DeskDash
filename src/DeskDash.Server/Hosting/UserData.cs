using DeskDash.Core.Settings;

namespace DeskDash.Server.Hosting;

/// <summary>The user's data folder, its settings.json and the address the server listens on.</summary>
public static class UserData
{
    public const int DefaultPort = 5267;

    /// <summary>
    /// The data folder comes from "DataDir" (--datadir C:\somewhere), default <see cref="AppPaths.DefaultDataDirectory"/>.
    /// Its settings.json becomes a configuration layer; later wins: appsettings.json, settings.json, environment
    /// variables, command line. The address comes from "Server" unless --urls or ASPNETCORE_URLS give one.
    /// </summary>
    public static AppPaths AddUserData(this WebApplicationBuilder builder, string[] args)
    {
        var configured = builder.Configuration["DataDir"];
        var paths = new AppPaths(Path.GetFullPath(configured is { Length: > 0 } ? configured : AppPaths.DefaultDataDirectory()));
        Directory.CreateDirectory(paths.DataDirectory);

        builder.Configuration.AddJsonFile(paths.SettingsFile, optional: true, reloadOnChange: true);
        builder.Configuration.AddEnvironmentVariables();
        builder.Configuration.AddCommandLine(args);

        builder.Services.AddSingleton(paths);
        builder.Services.AddSingleton(new SettingsStore(paths.SettingsFile));

        if (string.IsNullOrEmpty(builder.Configuration["urls"]))
        {
            builder.WebHost.UseUrls(ListenAddress(builder.Configuration));
        }

        return paths;
    }

    /// <summary>
    /// "Server": { "Port": 5267, "AllowLan": true }. With LAN access the server listens on every network card
    /// (http://0.0.0.0:5267), so phones on the same Wi-Fi reach it; without it only on this computer (localhost).
    /// </summary>
    public static string ListenAddress(IConfiguration configuration)
    {
        var port = configuration.GetValue("Server:Port", DefaultPort);
        if (port is < 1 or > 65535)
        {
            throw new InvalidOperationException($"Server:Port must be between 1 and 65535, not {port}.");
        }

        var lan = configuration.GetValue("Server:AllowLan", true);
        return $"http://{(lan ? "0.0.0.0" : "localhost")}:{port}";
    }
}
