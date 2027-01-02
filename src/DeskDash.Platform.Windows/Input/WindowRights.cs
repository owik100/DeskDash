using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Input;

/// <summary>Windows keeps keys and clicks of a program without administrator rights from the windows of one with them.</summary>
internal static partial class WindowRights
{
    /// <summary>
    /// Whether the window's program runs as administrator. Windows does not show the rights of such a program to one
    /// without them, which tells it too. False when nothing can be told.
    /// </summary>
    public static bool IsElevated(nint window)
    {
        const uint queryLimitedInformation = 0x1000;
        const uint tokenQuery = 0x8;
        const int tokenElevation = 20;
        const int accessDenied = 5;
        if (window == 0 || GetWindowThreadProcessId(window, out var processId) == 0)
        {
            return false;
        }

        var process = OpenProcess(queryLimitedInformation, false, processId);
        if (process == 0)
        {
            return false;
        }

        try
        {
            if (!OpenProcessToken(process, tokenQuery, out var token))
            {
                return Marshal.GetLastPInvokeError() == accessDenied;
            }

            try
            {
                return GetTokenInformation(token, tokenElevation, out var elevated, sizeof(uint), out _) && elevated != 0;
            }
            finally
            {
                CloseHandle(token);
            }
        }
        finally
        {
            CloseHandle(process);
        }
    }

    [LibraryImport("user32.dll")]
    private static partial uint GetWindowThreadProcessId(nint window, out uint processId);

    [LibraryImport("kernel32.dll")]
    private static partial nint OpenProcess(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, uint processId);

    [LibraryImport("advapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool OpenProcessToken(nint process, uint access, out nint token);

    [LibraryImport("advapi32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetTokenInformation(nint token, int kind, out uint value, int size, out int needed);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CloseHandle(nint handle);
}
