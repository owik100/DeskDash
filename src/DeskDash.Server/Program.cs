using System.Text.Json.Serialization;
using DeskDash.Core.Dashboards;
using DeskDash.Core.Platform;
using DeskDash.Server.Api;
using DeskDash.Server.Hosting;
using DeskDash.Server.Hubs;
using DeskDash.Server.Services;
using DeskDash.Server.Transports.SignalR;
using DeskDash.Server.Workers;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();

// --platform windows (default) | fake
builder.Services.AddPlatform(builder.Configuration);
builder.Services.AddDeskDashData(builder.Configuration);
builder.Services.AddDashboards(builder.Configuration);
builder.Services.AddDeskTransports();

builder.Services.AddSingleton<IConnectionTracker, ConnectionTracker>();
builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddHostedService<SystemMonitorWorker>();

var app = builder.Build();

var capabilities = app.Services.GetRequiredService<IPlatformCapabilities>();
app.Logger.LogInformation("Platform: {Platform}, elevated: {Elevated}", capabilities.Platform, capabilities.IsElevated);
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
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapControllers();
app.MapActions();
app.MapDashboards();
app.MapHub<DeskHub>("/hubs/desk");
app.MapHub<SystemHub>("/hubs/system"); // old app; removed in phase 2 once the phone uses /hubs/desk

app.Run();

/// <summary>Entry point; public so integration tests can start the server with WebApplicationFactory.</summary>
public partial class Program;
