namespace DeskDash.Core.Runtime;

/// <summary>
/// Puts a freshly written temporary file in place of the real one (devices.json, settings.json). Windows refuses the
/// swap while another program has the file open for a moment, as an antivirus does right after each write; then it
/// tries again after a short wait, up to about a second in all, before giving up with the last error.
/// </summary>
public static class FileReplace
{
    /// <summary>How many times the swap is tried.</summary>
    public const int Tries = 5;

    /// <summary>The wait before the second try; it doubles before each next one (50, 100, 200, 400 ms).</summary>
    private static readonly TimeSpan FirstWait = TimeSpan.FromMilliseconds(50);

    /// <summary>Moves <paramref name="temp"/> over <paramref name="path"/>.</summary>
    public static void Move(string temp, string path) =>
        Move(temp, path, (from, to) => File.Move(from, to, overwrite: true), Thread.Sleep);

    /// <summary>The same with the move and the wait given, for tests.</summary>
    public static void Move(string temp, string path, Action<string, string> move, Action<TimeSpan> wait)
    {
        var delay = FirstWait;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                move(temp, path);
                return;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && attempt < Tries)
            {
                wait(delay);
                delay *= 2;
            }
        }
    }
}
