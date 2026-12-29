using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Apps;

/// <param name="AppId">The id of an app installed as a package (store apps); null for other programs.</param>
public sealed record RunningProcess(int Id, string Path, string? AppId);

/// <param name="AppId">The id the program gave its window (AUMID); null for most.</param>
public sealed record AppWindow(nint Handle, int ProcessId, string? AppId);

/// <summary>What runs in this user's session, and the windows a person would find on the taskbar.</summary>
public static partial class RunningApps
{
    /// <summary>Programs of this session only: another user's are not the ones to show or bring forward.</summary>
    public static IReadOnlyList<RunningProcess> Processes()
    {
        var ids = new uint[1024];
        uint bytes;
        while (EnumProcesses(ids, (uint)ids.Length * sizeof(uint), out bytes) && bytes == ids.Length * sizeof(uint))
        {
            ids = new uint[ids.Length * 2];
        }

        ProcessIdToSessionId((uint)Environment.ProcessId, out var own);
        var processes = new List<RunningProcess>();
        var text = new char[1024];
        foreach (var id in ids.AsSpan(0, (int)(bytes / sizeof(uint))))
        {
            if (id == 0 || !ProcessIdToSessionId(id, out var session) || session != own)
            {
                continue;
            }

            const uint queryLimitedInformation = 0x1000;
            var process = OpenProcess(queryLimitedInformation, false, id);
            if (process == 0)
            {
                continue;
            }

            try
            {
                var length = (uint)text.Length;
                if (QueryFullProcessImageName(process, 0, text, ref length))
                {
                    var path = new string(text, 0, (int)length);
                    length = (uint)text.Length;
                    // The length counts the zero at the end.
                    var appId = GetApplicationUserModelId(process, ref length, text) == 0 && length > 1 ? new string(text, 0, (int)length - 1) : null;
                    processes.Add(new RunningProcess((int)id, path, appId));
                }
            }
            finally
            {
                CloseHandle(process);
            }
        }

        return processes;
    }

    /// <summary>The main windows, the one used last first. Call on an STA thread: reading their ids goes through the shell.</summary>
    public static unsafe IReadOnlyList<AppWindow> Windows()
    {
        var handles = new List<nint>();
        var list = GCHandle.Alloc(handles);
        try
        {
            EnumWindows(&Add, GCHandle.ToIntPtr(list));
        }
        finally
        {
            list.Free();
        }

        return [.. handles.Where(IsMain).Select(window =>
        {
            GetWindowThreadProcessId(window, out var process);
            return new AppWindow(window, (int)process, AppIdOf(window));
        })];
    }

    [UnmanagedCallersOnly]
    private static int Add(nint window, nint list)
    {
        ((List<nint>)GCHandle.FromIntPtr(list).Target!).Add(window);
        return 1;
    }

    /// <summary>Visible, of no other window, with a title; not a tool window, the desktop or a store app put to sleep.</summary>
    private static bool IsMain(nint window)
    {
        const uint owner = 4;
        const int extendedStyle = -20;
        const long toolWindow = 0x80;
        const uint cloaked = 14;
        const int byTheApp = 1;
        if (!IsWindowVisible(window) || GetWindow(window, owner) != 0 || GetWindowTextLength(window) == 0 || (GetWindowLongPtr(window, extendedStyle) & toolWindow) != 0)
        {
            return false;
        }

        // Hidden by the shell is a window on another virtual desktop: that one can be brought forward.
        if (DwmGetWindowAttribute(window, cloaked, out var reason, sizeof(int)) == 0 && (reason & byTheApp) != 0)
        {
            return false;
        }

        var name = new char[64];
        return new string(name, 0, GetClassName(window, name, name.Length)) is not ("Progman" or "WorkerW");
    }

    private static string? AppIdOf(nint window)
    {
        if (ShellInterop.SHGetPropertyStoreForWindow(window, typeof(ShellInterop.IPropertyStore).GUID, out var store) != 0 || store is null)
        {
            return null;
        }

        try
        {
            if (store.GetValue(ShellInterop.AppUserModelId, out var value) != 0)
            {
                return null;
            }

            var text = value.Type == ShellInterop.PropVariant.Text ? Marshal.PtrToStringUni(value.Pointer) : null;
            ShellInterop.PropVariantClear(ref value);
            return string.IsNullOrEmpty(text) ? null : text;
        }
        finally
        {
            Marshal.ReleaseComObject(store);
        }
    }

    [LibraryImport("kernel32.dll", EntryPoint = "K32EnumProcesses")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool EnumProcesses([Out] uint[] ids, uint size, out uint used);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool ProcessIdToSessionId(uint process, out uint session);

    [LibraryImport("kernel32.dll")]
    private static partial nint OpenProcess(uint access, [MarshalAs(UnmanagedType.Bool)] bool inherit, uint id);

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CloseHandle(nint handle);

    [LibraryImport("kernel32.dll", EntryPoint = "QueryFullProcessImageNameW", StringMarshalling = StringMarshalling.Utf16)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool QueryFullProcessImageName(nint process, uint flags, [Out] char[] path, ref uint length);

    [LibraryImport("kernel32.dll", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int GetApplicationUserModelId(nint process, ref uint length, [Out] char[] id);

    [LibraryImport("user32.dll")]
    private static unsafe partial int EnumWindows(delegate* unmanaged<nint, nint, int> each, nint parameter);

    [LibraryImport("user32.dll")]
    private static partial uint GetWindowThreadProcessId(nint window, out uint process);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool IsWindowVisible(nint window);

    [LibraryImport("user32.dll")]
    private static partial nint GetWindow(nint window, uint relation);

    [LibraryImport("user32.dll", EntryPoint = "GetWindowTextLengthW")]
    private static partial int GetWindowTextLength(nint window);

    [LibraryImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static partial nint GetWindowLongPtr(nint window, int index);

    [LibraryImport("user32.dll", EntryPoint = "GetClassNameW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int GetClassName(nint window, [Out] char[] name, int length);

    [LibraryImport("dwmapi.dll")]
    private static partial int DwmGetWindowAttribute(nint window, uint attribute, out int value, int size);
}
