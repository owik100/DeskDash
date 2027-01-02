using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using DeskDash.Core.Shortcuts;

namespace DeskDash.Platform.Windows.Input;

/// <summary>
/// Presses keys with SendInput, without administrator rights. Windows keeps such keys from a window that runs as
/// administrator, and takes none while it is locked or asks for permission (UAC): both are told instead of passed over.
/// </summary>
public sealed partial class WindowsKeyboard : IKeyboard
{
    /// <summary>Programs that look at the keyboard now and then (OBS, games) miss keys that are down for less.</summary>
    private static readonly TimeSpan Held = TimeSpan.FromMilliseconds(50);

    private readonly bool _elevated = WindowsElevation.IsElevated();

    // Two shortcuts at once would mix their keys.
    private readonly Lock _gate = new();

    public void Press(KeyChord keys)
    {
        lock (_gate)
        {
            var window = GetForegroundWindow();
            if (!_elevated && IsElevated(window))
            {
                throw new PlatformException("The window in front runs as administrator, and Windows lets DeskDash press no keys there");
            }

            // Zero for some windows (a console): then the layout of this program.
            var layout = GetKeyboardLayout(GetWindowThreadProcessId(window, out _));
            if (layout == 0)
            {
                layout = GetKeyboardLayout(0);
            }

            var strokes = KeyStrokes.Of(keys, scanCode => (ushort)MapVirtualKeyEx(scanCode, ScanCodeToKey, layout));
            if (strokes.Any(s => s.VirtualKey == 0))
            {
                throw new PlatformException($"The keyboard layout in use has no key for {keys}");
            }

            var taken = Send(strokes, up: false, layout);
            if (taken == strokes.Count)
            {
                Thread.Sleep(Held);
            }

            // Those that went down come up whatever happened: a Ctrl left down would spoil all that is typed next.
            Send([.. strokes.Take(taken).Reverse()], up: true, layout);
            if (taken < strokes.Count)
            {
                throw new PlatformException("Windows takes no keys now: the PC is locked or asks for permission");
            }
        }
    }

    /// <summary>How many of them Windows took.</summary>
    private static unsafe int Send(IReadOnlyList<KeyStroke> strokes, bool up, nint layout)
    {
        var inputs = strokes.Select(s => new KeyInput
        {
            Type = KeyboardInput,
            VirtualKey = s.VirtualKey,
            ScanCode = (ushort)MapVirtualKeyEx(s.VirtualKey, KeyToScanCode, layout),
            Flags = (s.Extended ? ExtendedKey : 0) | (up ? KeyUp : 0),
        }).ToArray();
        fixed (KeyInput* first = inputs)
        {
            return inputs.Length == 0 ? 0 : (int)SendInput((uint)inputs.Length, first, sizeof(KeyInput));
        }
    }

    /// <summary>
    /// Whether the window's program runs as administrator. Windows does not show the rights of such a program to one
    /// without them, which tells it too. False when nothing can be told.
    /// </summary>
    private static bool IsElevated(nint window)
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

    private const uint KeyboardInput = 1;
    private const uint ExtendedKey = 0x1;
    private const uint KeyUp = 0x2;
    private const uint KeyToScanCode = 0;
    private const uint ScanCodeToKey = 1;

    /// <summary>INPUT with a KEYBDINPUT, as large as with the largest of its kinds (64-bit Windows).</summary>
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    internal struct KeyInput
    {
        [FieldOffset(0)]
        public uint Type;

        [FieldOffset(8)]
        public ushort VirtualKey;

        [FieldOffset(10)]
        public ushort ScanCode;

        [FieldOffset(12)]
        public uint Flags;

        [FieldOffset(16)]
        public uint Time;

        [FieldOffset(24)]
        public nint Extra;
    }

    [LibraryImport("user32.dll")]
    private static unsafe partial uint SendInput(uint count, KeyInput* inputs, int size);

    [LibraryImport("user32.dll", EntryPoint = "MapVirtualKeyExW")]
    private static partial uint MapVirtualKeyEx(uint code, uint mapType, nint layout);

    [LibraryImport("user32.dll")]
    private static partial nint GetKeyboardLayout(uint thread);

    [LibraryImport("user32.dll")]
    private static partial nint GetForegroundWindow();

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
