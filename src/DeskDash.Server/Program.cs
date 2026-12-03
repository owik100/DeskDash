using System.Text.Json.Serialization;
using DeskDash.Platform.Windows;
using DeskDash.Server.Hubs;
using DeskDash.Server.Services;
using DeskDash.Server.Workers;

// Temporary: LibreHardwareMonitor needs admin rights for CPU temperatures.
// Removed in phase 1b, when the server stops requiring elevation.
if (!WindowsElevation.IsElevated())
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

builder.Services.AddWindowsPlatform();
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
