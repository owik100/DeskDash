using DeskDash.Server.Hosting;
using DeskDash.Server.Logs;

namespace DeskDash.Server.Api.Admin;

/// <summary>GET /api/admin/logs: the last log lines for the admin panel's Logs tab, which asks every second.</summary>
public static class AdminLogsEndpoints
{
    /// <summary>The most lines one answer carries.</summary>
    public const int MaxLines = 500;

    public static RouteGroupBuilder MapLogs(this RouteGroupBuilder group)
    {
        group.MapGet("/logs", GetLogs)
            .WithName("GetLogs")
            .WithSummary("Log lines after ?after=<id> (all kept in memory when left out), oldest first, and where the log file is");
        return group;
    }

    private static AdminLogsDto GetLogs(long? after, int? limit, LogBuffer buffer, LogSwitch logSwitch, AppPaths paths, TimeProvider time)
    {
        var (entries, missed) = buffer.After(Math.Max(0, after ?? 0), Math.Clamp(limit ?? MaxLines, 1, MaxLines));
        var today = Path.Combine(paths.LogsDirectory, $"deskdash-{time.GetLocalNow():yyyy-MM-dd}.log");
        return new AdminLogsDto(entries, buffer.LastId, missed, logSwitch.WriteToFile, paths.LogsDirectory, File.Exists(today) ? today : null);
    }
}

/// <param name="Entries">Oldest first.</param>
/// <param name="Last">The newest line's id: the next ?after=.</param>
/// <param name="Missed">Lines after ?after= that are no longer in memory (or beyond the limit).</param>
/// <param name="WriteToFile">Whether the log also goes to the file ("Logs:WriteToFile").</param>
/// <param name="File">Today's log file, or null when there is none yet.</param>
public sealed record AdminLogsDto(IReadOnlyList<LogEntry> Entries, long Last, bool Missed, bool WriteToFile, string Folder, string? File);
