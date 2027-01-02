using System.Runtime.InteropServices;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Windows.Input;

/// <summary>
/// Moves the pointer and clicks with SendInput, without administrator rights. Windows may keep that from a window that runs
/// as administrator without saying so, and takes none while it is locked or asks for permission (UAC): both are told.
/// </summary>
public sealed partial class WindowsMouse : IMouse
{
    private readonly bool _elevated = WindowsElevation.IsElevated();

    public void Do(IReadOnlyList<MouseStep> steps)
    {
        var inputs = InputsOf(steps, swapped: GetSystemMetrics(SwappedButtons) != 0);
        if (inputs.Length == 0)
        {
            return;
        }

        if (Send(inputs) < inputs.Length)
        {
            throw new PlatformException("Windows takes no mouse now: the PC is locked or asks for permission");
        }

        if (_elevated)
        {
            return;
        }

        if (steps.Any(s => s.Kind == MouseStepKind.Press) && GetCursorPos(out var at) && WindowRights.IsElevated(WindowFromPoint(at)))
        {
            throw new PlatformException("The window under the pointer runs as administrator, and Windows lets DeskDash click nothing there");
        }

        if (WindowRights.IsElevated(GetForegroundWindow()))
        {
            throw new PlatformException("The window in front runs as administrator: Windows may keep DeskDash's mouse from it");
        }
    }

    /// <param name="swapped">The user changed the buttons over: Windows then takes the right one as the main one.</param>
    internal static MouseInput[] InputsOf(IEnumerable<MouseStep> steps, bool swapped)
    {
        var inputs = new List<MouseInput>();
        foreach (var step in steps)
        {
            switch (step.Kind)
            {
                case MouseStepKind.Move when step.X != 0 || step.Y != 0:
                    inputs.Add(new() { X = step.X, Y = step.Y, Flags = Move });
                    break;
                case MouseStepKind.Scroll:
                    if (step.Y != 0)
                    {
                        inputs.Add(new() { Data = step.Y, Flags = Wheel });
                    }

                    if (step.X != 0)
                    {
                        inputs.Add(new() { Data = step.X, Flags = SideWheel });
                    }

                    break;
                case MouseStepKind.Press or MouseStepKind.Release:
                    var down = step.Button switch
                    {
                        MouseButton.Middle => MiddleDown,
                        MouseButton.Left => swapped ? RightDown : LeftDown,
                        _ => swapped ? LeftDown : RightDown,
                    };
                    // Letting a button go is the next flag after pressing it.
                    inputs.Add(new() { Flags = step.Kind == MouseStepKind.Press ? down : down << 1 });
                    break;
            }
        }

        return [.. inputs];
    }

    private static unsafe int Send(MouseInput[] inputs)
    {
        fixed (MouseInput* first = inputs)
        {
            return (int)SendInput((uint)inputs.Length, first, sizeof(MouseInput));
        }
    }

    internal const uint Move = 0x1;
    internal const uint LeftDown = 0x2;
    internal const uint RightDown = 0x8;
    internal const uint MiddleDown = 0x20;
    internal const uint Wheel = 0x800;
    internal const uint SideWheel = 0x1000;
    private const int SwappedButtons = 23;

    /// <summary>INPUT with a MOUSEINPUT (64-bit Windows); type 0, the mouse.</summary>
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    internal struct MouseInput
    {
        [FieldOffset(0)]
        public uint Type;

        [FieldOffset(8)]
        public int X;

        [FieldOffset(12)]
        public int Y;

        [FieldOffset(16)]
        public int Data;

        [FieldOffset(20)]
        public uint Flags;

        [FieldOffset(24)]
        public uint Time;

        [FieldOffset(32)]
        public nint Extra;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [LibraryImport("user32.dll")]
    private static unsafe partial uint SendInput(uint count, MouseInput* inputs, int size);

    [LibraryImport("user32.dll")]
    private static partial int GetSystemMetrics(int index);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetCursorPos(out Point point);

    [LibraryImport("user32.dll")]
    private static partial nint WindowFromPoint(Point point);

    [LibraryImport("user32.dll")]
    private static partial nint GetForegroundWindow();
}
