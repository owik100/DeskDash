namespace DeskDash.Core.Platform;

public enum MouseButton
{
    Left,
    Right,
    Middle,
}

public enum MouseStepKind
{
    /// <summary>The pointer goes by X and Y from where it is, as a mouse's does: to the right and down.</summary>
    Move,

    /// <summary>The wheel turns by X (to the right) and Y (up), 120 for one notch.</summary>
    Scroll,

    Press,
    Release,
}

/// <param name="X">Of a move and a scroll.</param>
/// <param name="Y">Of a move and a scroll.</param>
/// <param name="Button">Of a press and a release: the left one is the main one, also where the user changed them over.</param>
public readonly record struct MouseStep(MouseStepKind Kind, int X = 0, int Y = 0, MouseButton Button = MouseButton.Left);

/// <summary>Moves the pointer of this computer and clicks as its mouse does. Who may is for the caller to know.</summary>
public interface IMouse
{
    /// <summary>Does the steps in their order. Throws <see cref="PlatformException"/> when the system does not take them, or may not.</summary>
    void Do(IReadOnlyList<MouseStep> steps);
}
