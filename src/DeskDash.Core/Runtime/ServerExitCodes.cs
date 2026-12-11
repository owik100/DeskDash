namespace DeskDash.Core.Runtime;

/// <summary>Exit codes of the server that the tray explains in words (any other: "its log tells why").</summary>
public static class ServerExitCodes
{
    /// <summary>
    /// The server could not listen on its port: another program (or another DeskDash) uses it, or Windows keeps it
    /// for itself (a reserved port range). Another port goes in settings.json: "Server": { "Port": ... }.
    /// </summary>
    public const int PortUnavailable = 3;
}
