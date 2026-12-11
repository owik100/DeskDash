namespace DeskDash.Server.Hosting;

/// <summary>The dashboards shipped with the server (its Dashboards folder), copied to the user's folder on the first run.</summary>
public static class DefaultDashboards
{
    /// <summary>
    /// Copies the *.json files from <paramref name="source"/> when <paramref name="target"/> does not exist yet.
    /// Once the folder exists nothing is copied again, so edited and deleted dashboards stay that way.
    /// The files go to a temporary folder first, so a crash in the middle doesn't leave half of them.
    /// Returns whether it copied.
    /// </summary>
    public static bool CopyIfMissing(string source, string target)
    {
        if (Directory.Exists(target))
        {
            return false;
        }

        var temp = target + ".tmp";
        if (Directory.Exists(temp))
        {
            Directory.Delete(temp, recursive: true);
        }

        Directory.CreateDirectory(temp);
        if (Directory.Exists(source))
        {
            foreach (var file in Directory.EnumerateFiles(source, "*.json"))
            {
                File.Copy(file, Path.Combine(temp, Path.GetFileName(file)));
            }
        }

        MoveDirectory(temp, target);
        return true;
    }

    /// <summary>
    /// Renames a folder, trying again for a short while when Windows refuses with "access denied".
    /// An antivirus that scans the files just copied in keeps them open for a moment, and a folder
    /// with an open file in it can't be renamed until the scan is done.
    /// </summary>
    public static void MoveDirectory(string from, string to, int attempts = 10, int delayMs = 100)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                Directory.Move(from, to);
                return;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && attempt < attempts && !Directory.Exists(to))
            {
                Thread.Sleep(delayMs * attempt);
            }
        }
    }
}
