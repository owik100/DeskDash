using System.Text.Json;
using System.Text.Json.Serialization;

namespace DeskDash.Core.Runtime;

/// <summary>
/// running.json in the data folder: written by the server once it listens, deleted when it stops. The tray reads it
/// to know whether a server runs (also one started elsewhere, e.g. from Visual Studio) and on which port. A file
/// left behind by a server that crashed names a process that no longer runs: <see cref="IsAlive"/> tells.
/// </summary>
/// <param name="ProcessId">The server's process.</param>
/// <param name="Port">The port it listens on; null when it reports no address.</param>
/// <param name="Urls">The addresses it listens on, e.g. "http://0.0.0.0:5267".</param>
public sealed record RunningServer(
    int ProcessId,
    int? Port,
    IReadOnlyList<string> Urls,
    string Version,
    DateTimeOffset StartedAt)
{
    public const string FileName = "running.json";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The file's contents, or null when it is missing or can't be read (being written, broken).</summary>
    public static RunningServer? Read(string file)
    {
        try
        {
            return JsonSerializer.Deserialize<RunningServer>(File.ReadAllText(file), Json);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Writes the file atomically (a reader never sees half of it). The rename is tried again for a short while when
    /// Windows refuses it: an antivirus scanning the file just written keeps it open for a moment.
    /// </summary>
    public void Write(string file)
    {
        var temporary = file + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(this, Json));
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                File.Move(temporary, file, overwrite: true);
                return;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && attempt < 10)
            {
                Thread.Sleep(100 * attempt);
            }
        }
    }

    /// <summary>Deletes the file when it still describes <paramref name="processId"/>: another server may have replaced it.</summary>
    public static void Delete(string file, int processId)
    {
        try
        {
            if (Read(file)?.ProcessId == processId)
            {
                File.Delete(file);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Left behind: the next reader sees that the process is gone.
        }
    }

    /// <summary>Whether the process still runs and started when the file says (process ids are reused).</summary>
    public bool IsAlive()
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(ProcessId);
            if (process.HasExited)
            {
                return false;
            }

            // A reused id belongs to a process that started later; a second of slack for clock rounding.
            return process.StartTime.ToUniversalTime() <= StartedAt.UtcDateTime.AddSeconds(1);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return false;
        }
    }
}
