using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Apps;

/// <summary>
/// Brings a window to the front. Windows lets only the program the user works with do that, so that nothing jumps in front
/// of what they type; the server, in the background, first has to be the one the last input came from.
/// </summary>
internal static partial class Foreground
{
    /// <summary>False when Windows did not allow it; the window's button on the taskbar flashes then.</summary>
    public static bool Bring(nint window)
    {
        const int restore = 9;
        if (IsIconic(window))
        {
            ShowWindowAsync(window, restore);
        }

        Allow();
        SetForegroundWindow(window);

        // The window's own program does the switching: a moment for it.
        for (var i = 0; i < 10; i++)
        {
            if (GetForegroundWindow() == window)
            {
                return true;
            }

            Thread.Sleep(30);
        }

        Flash(window);
        return false;
    }

    /// <summary>
    /// Makes this process the one with the last input, so Windows lets it, or a program it starts, come to the front. The
    /// input is a mouse move by nothing: the pointer stays and no program sees a click or a key.
    /// </summary>
    public static unsafe void Allow()
    {
        var nothing = default(Input); // type 0: the mouse, moved by 0 with no button
        SendInput(1, &nothing, sizeof(Input));
    }

    private static unsafe void Flash(nint window)
    {
        const uint taskbarUntilForeground = 0x2 | 0xC;
        var flash = new FlashInfo { Size = (uint)sizeof(FlashInfo), Window = window, Flags = taskbarUntilForeground, Count = 3 };
        FlashWindowEx(in flash);
    }

    /// <summary>INPUT with a MOUSEINPUT, the largest of its kinds.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct Input
    {
        public uint Type;
        public int X;
        public int Y;
        public uint Data;
        public uint Flags;
        public uint Time;
        public nint Extra;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FlashInfo
    {
        public uint Size;
        public nint Window;
        public uint Flags;
        public uint Count;
        public uint Timeout;
    }

    [LibraryImport("user32.dll")]
    private static unsafe partial uint SendInput(uint count, Input* inputs, int size);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool SetForegroundWindow(nint window);

    [LibraryImport("user32.dll")]
    private static partial nint GetForegroundWindow();

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool IsIconic(nint window);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool ShowWindowAsync(nint window, int command);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool FlashWindowEx(in FlashInfo flash);
}
