using System.Diagnostics;
using System.Reflection;

namespace DeskDash.Server.Hosting;

/// <summary>The server's version and start time, for Hello and the admin status.</summary>
public static class ServerInfo
{
    /// <summary>InformationalVersion without the commit hash, e.g. "1.0.0".</summary>
    public static string Version { get; } =
        (typeof(ServerInfo).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "0.0.0")
        .Split('+')[0];

    public static DateTimeOffset StartedAt { get; } = Process.GetCurrentProcess().StartTime.ToUniversalTime();
}
