using DeskDash.Core.Settings;
using Microsoft.Extensions.Configuration.Json;

namespace DeskDash.Server.Hosting;

/// <summary>The user's data folder, its settings.json and the address the server listens on.</summary>
public static class UserData
{
    public const int DefaultPort = 5267;

    /// <summary>The HTTPS port for phones: next to <see cref="DefaultPort"/>, which is for this computer only.</summary>
    public const int DefaultSecurePort = 5268;

    /// <summary>
    /// The data folder comes from "DataDir" (--datadir C:\somewhere), default <see cref="AppPaths.DefaultDataDirectory"/>.
    /// Its settings.json becomes a configuration layer; later wins: appsettings.json, settings.json, environment
    /// variables, command line. The addresses come from "Server" unless --urls or ASPNETCORE_URLS give them; an https
    /// address shows the <see cref="ServerCertificate"/> either way.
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
        var development = builder.Environment.IsDevelopment();
        var urls = builder.Configuration["urls"];
        builder.Services.AddSingleton(new ListenSettings(
            settings.Port, settings.SecurePort, string.IsNullOrEmpty(urls) ? null : urls, DevHttp(builder.Configuration, development)));
        if (string.IsNullOrEmpty(urls))
        {
            builder.WebHost.UseUrls(ListenAddress(builder.Configuration, development));
        }

        // Made (or read) once at start, before the first phone connects; Program resolves it after Build so a problem
        // with the file is logged at startup.
        builder.Services.AddSingleton(sp => new ServerCertificate(
            paths.CertificateFile, Environment.MachineName, sp.GetService<TimeProvider>() ?? TimeProvider.System, sp.GetRequiredService<ILogger<ServerCertificate>>()));
        // Looked up on every new connection, so a renewed certificate is shown at once, without a restart.
        builder.WebHost.ConfigureKestrel(kestrel => kestrel.ConfigureHttpsDefaults(https =>
            https.ServerCertificateSelector = (_, _) => kestrel.ApplicationServices.GetRequiredService<ServerCertificate>().Current));

        return paths;
    }

    /// <summary>
    /// "Server": { "Port": 5267, "SecurePort": 5268 }: plain HTTP on this computer only (http://localhost:5267: the
    /// admin panel, its preview, the tray), and HTTPS on every network card (https://0.0.0.0:5268), so phones on the
    /// same Wi-Fi reach it encrypted. Traffic to localhost never leaves the computer, and the port is closed to the
    /// network. With <see cref="DevHttp"/> the HTTP port takes the network too. A port that can't be used gives the
    /// default; it is logged at startup.
    /// </summary>
    public static string ListenAddress(IConfiguration configuration, bool development)
    {
        var settings = DeskSettings.Read(configuration, DeskSettings.Defaults, out _);
        var http = DevHttp(configuration, development) ? "0.0.0.0" : "localhost";
        return $"http://{http}:{settings.Port};https://0.0.0.0:{settings.SecurePort}";
    }

    /// <summary>"Server": { "DevHttp": true }, which counts only in the Development environment (Visual Studio).</summary>
    public static bool DevHttp(IConfiguration configuration, bool development) =>
        development && DeskSettings.Read(configuration, DeskSettings.Defaults, out _).DevHttp;
}
