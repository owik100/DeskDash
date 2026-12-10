using System.Text.Json.Serialization;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Server.Api;
using DeskDash.Server.Api.Admin;
using DeskDash.Server.Hosting;
using DeskDash.Server.Transports.SignalR;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

var builder = WebApplication.CreateBuilder(args);

// The data folder (%APPDATA%\DeskDash; --datadir), its settings.json and the address to listen on.
var paths = builder.AddUserData(args);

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

    // Last, so it is what the console shows: where to connect, with this computer's LAN address for the phone, and
    // the admin panel's link with the key (this computer only; see AdminKey).
    var listening = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
    if (listening.Count > 0)
    {
        // The link with the admin key only while the panel needs it (phones on USB); see AdminKey.
        var adminKey = app.Services.GetRequiredService<AdminKey>();
        app.Logger.LogInformation("{Addresses}",
            ListenAddresses.Describe(listening, ListenAddresses.Lan(), adminKey.Required ? adminKey.Value : null));
    }
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// The admin panel's files at /admin (this computer only); its API is /api/admin.
app.UseAdminPanel();

app.MapDataApi();
app.MapActions();
app.MapDashboards();
app.MapPairing();
app.MapDevices();
app.MapAppPage();
app.MapAdmin();
app.MapHub<DeskHub>("/hubs/desk");

app.Run();

/// <summary>Entry point; public so integration tests can start the server with WebApplicationFactory.</summary>
public partial class Program;
