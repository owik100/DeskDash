using System.Security.Principal;
using DeskDash.API.Hubs;
using DeskDash.API.Services;
using DeskDash.API.Workers;

if (!IsRunningAsAdministrator())
{
    Console.ForegroundColor = ConsoleColor.Red;
    Console.WriteLine("ERROR: This application requires administrator privileges.");
    Console.WriteLine("Please run as administrator for hardware monitoring to work.");
    Console.ResetColor();
    Environment.Exit(1);
}

var builder = WebApplication.CreateBuilder(args);

static bool IsRunningAsAdministrator()
{
    using var identity = WindowsIdentity.GetCurrent();
    var principal = new WindowsPrincipal(identity);
    return principal.IsInRole(WindowsBuiltInRole.Administrator);
}

// Add services to the container.

builder.Services.AddControllers();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowMobileApp", policy =>
    {
        policy.SetIsOriginAllowed(_ => true)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

builder.Services.AddSingleton<ISystemMonitorService, SystemMonitorService>();
builder.Services.AddSingleton<IAudioService, AudioService>();
builder.Services.AddSingleton<IConnectionTracker, ConnectionTracker>();

builder.Services.AddSignalR();
builder.Services.AddHostedService<SystemMonitorWorker>();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("AllowMobileApp");

app.UseAuthorization();

app.MapControllers();
app.MapHub<SystemHub>("/hubs/system");

app.Run();
