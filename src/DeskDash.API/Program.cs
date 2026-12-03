using System.Security.Principal;
using System.Text.Json.Serialization;
using DeskDash.API.Hubs;
using DeskDash.API.Services;
using DeskDash.API.Workers;

// Temporary: LibreHardwareMonitor needs admin rights for CPU temperatures.
// Removed in phase 1b (see docs/PLAN.md).
if (!IsRunningAsAdministrator())
{
    Console.ForegroundColor = ConsoleColor.Red;
    Console.WriteLine("ERROR: This application requires administrator privileges.");
    Console.WriteLine("Please run as administrator for hardware monitoring to work.");
    Console.ResetColor();
    Environment.Exit(1);
}

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();

builder.Services.AddSingleton<ISystemMonitorService, SystemMonitorService>();
builder.Services.AddSingleton<IAudioService, AudioService>();
builder.Services.AddSingleton<IConnectionTracker, ConnectionTracker>();

builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddHostedService<SystemMonitorWorker>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapControllers();
app.MapHub<SystemHub>("/hubs/system");

app.Run();

static bool IsRunningAsAdministrator()
{
    using var identity = WindowsIdentity.GetCurrent();
    var principal = new WindowsPrincipal(identity);
    return principal.IsInRole(WindowsBuiltInRole.Administrator);
}
