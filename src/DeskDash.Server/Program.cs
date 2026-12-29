using System.Text.Json.Serialization;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Core.Runtime;
using DeskDash.Server.Api;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Hosting;
using DeskDash.Server.Logs;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

var builder = WebApplication.CreateBuilder(args);

// The data folder (%APPDATA%\DeskDash; --datadir), its settings.json and the address to listen on.
var paths = builder.AddUserData(args);

// The log also goes to logs\ in the data folder ("Logs:WriteToFile"): in the background there is no console to read
// it from. The last lines stay in memory for the admin panel's Logs tab.
var logSwitch = new LogSwitch(DeskSettings.Read(builder.Configuration, DeskSettings.Defaults, out _).LogsToFile);
builder.Services.AddSingleton(logSwitch);
builder.Services.AddSingleton<LogBuffer>();

// Started by the tray: it ends when the tray does.
if (builder.Configuration[ParentWatch.Setting] is { Length: > 0 } parentText)
{
    if (int.TryParse(parentText, out var parentId) && parentId > 0)
    {
        builder.Services.AddHostedService(sp => ActivatorUtilities.CreateInstance<ParentWatch>(sp, parentId));
    }
    else
    {
        Console.Error.WriteLine($"{ParentWatch.Setting} must be a process id, not '{parentText}'; ignored.");
    }
}
builder.Services.AddSingleton<ILoggerProvider>(_ => new FileLoggerProvider(paths.LogsDirectory, TimeProvider.System, logSwitch));
builder.Services.AddSingleton<ILoggerProvider>(sp => new MemoryLoggerProvider(sp.GetRequiredService<LogBuffer>(), TimeProvider.System));

// Enums as text ("needsSetup"), the same in HTTP responses and SignalR messages.
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();

// --platform windows (default) | fake
builder.Services.AddPlatform(builder.Configuration);
builder.Services.AddDeskDashData(builder.Configuration);
builder.Services.AddDashboards(builder.Configuration);
builder.Services.AddDevices();
builder.Services.AddDeskTransports();

builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

var app = builder.Build();

var capabilities = app.Services.GetRequiredService<IPlatformCapabilities>();
app.Logger.LogInformation("Platform: {Platform}, elevated: {Elevated}", capabilities.Platform, capabilities.IsElevated);
app.Logger.LogInformation("Data folder: {Path}", paths.DataDirectory);
app.Logger.LogInformation("Log: {Path}", paths.LogsDirectory);
// Read or made now, so a problem with its file shows at startup, before the first phone connects.
app.Services.GetRequiredService<ServerCertificate>();
if (app.Services.GetRequiredService<ListenSettings>().DevHttp)
{
    app.Logger.LogWarning(
        "DEVELOPMENT: phones in the network may connect over plain HTTP, unencrypted (Server:DevHttp). " +
        "For the app in Expo Go only; never on a computer people use.");
}
if (capabilities.Platform == "fake")
{
    app.Logger.LogWarning(
        "FAKE PLATFORM: all data is made up and audio changes stay in memory. " +
        "For development, tests and demos only; start without --platform fake for real data.");
}
// Logged once the server has started: some states depend on other programs (the LibreHardwareMonitor
// web server) and are known only after the first read.
app.Lifetime.ApplicationStarted.Register(() =>
{
    foreach (var feature in Enum.GetValues<PlatformFeature>())
    {
        var status = capabilities.GetStatus(feature);
        if (status.State != CapabilityState.Available)
        {
            app.Logger.LogWarning("{Feature} is {State}: {Reason}", feature, status.State, status.Reason);
        }
    }

    // Reading the folder now also logs files with problems at startup, not only on the first request.
    var dashboards = app.Services.GetRequiredService<DashboardFolder>();
    app.Logger.LogInformation("Dashboards: {Count} in {Path}", dashboards.All().Count, dashboards.Path);
    var devices = app.Services.GetRequiredService<DeviceRegistry>();
    app.Logger.LogInformation("Paired devices: {Count} in {Path}", devices.All().Count, devices.Path);

    // For the tray: this server runs, with its process and port. Deleted when it stops.
    try
    {
        new RunningServer(Environment.ProcessId, ServerPort.Of(app.Services.GetRequiredService<IServer>()),
                listeningNow(), ServerInfo.Version, ServerInfo.StartedAt)
            .Write(paths.RunningFile);
    }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
    {
        app.Logger.LogWarning("Can't write {Path}: {Error}; the tray won't see this server", paths.RunningFile, ex.Message);
    }

    // Last, so it is what the console shows: where to connect, with this computer's LAN address for the phone, and
    // the admin panel's link with the key (this computer only; see AdminKey).
    var listening = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
    if (listening.Count > 0)
    {
        var lan = ListenAddresses.Lan();
        app.Logger.LogInformation("{Addresses}", ListenAddresses.Describe(listening, lan));

        // The link with the admin key only while the panel needs it (phones on USB), and only in the console: never
        // in the log files (people attach them to bug reports) or the panel's Logs tab. The tray reads admin.key.
        var adminKey = app.Services.GetRequiredService<AdminKey>();
        if (adminKey.Required && ListenAddresses.AdminKeyLink(listening, lan, adminKey.Value) is { } link)
        {
            Console.WriteLine(link);
        }
    }
});

app.Lifetime.ApplicationStopping.Register(() => RunningServer.Delete(paths.RunningFile, Environment.ProcessId));

IReadOnlyList<string> listeningNow() =>
    app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()?.Addresses.ToList() ?? [];

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// The admin panel's files at /admin (this computer only); its API is /api/admin.
app.UseAdminPanel();
// The browser client at /app (on the HTTPS port; 404 while Browser.Enabled is off).
app.UseBrowserApp();

app.MapDataApi();
app.MapMedia();
app.MapAppIcons();
app.MapActions();
app.MapDashboards();
app.MapPairing();
app.MapBrowserPairing();
app.MapDevices();
app.MapAgentAsks();
app.MapAdmin();
app.MapHub<DeskHub>("/hubs/desk");

try
{
    app.Run();
}
catch (Exception ex) when (PortProblem.IsPortUnavailable(ex))
{
    // Said in words for the console and the log; the tray explains the exit code (its menu shows no log).
    var listen = app.Services.GetRequiredService<ListenSettings>();
    var where = listen.Override ?? $"port {listen.Port} or {listen.SecurePort}";
    app.Logger.LogCritical(
        "DeskDash can't listen on {Where}: {Reason} Another program (or another DeskDash) uses it, or Windows keeps it " +
        "for itself. Choose other ports in {File}, e.g. \"Server\": {{ \"Port\": 5277, \"SecurePort\": 5278 }}, then start DeskDash again.",
        where, ex.Message, paths.SettingsFile);
    Environment.ExitCode = ServerExitCodes.PortUnavailable;
    // Writes out the log (the file logger writes in batches) before the process ends.
    await app.DisposeAsync();
}

/// <summary>Entry point; public so integration tests can start the server with WebApplicationFactory.</summary>
public partial class Program;
