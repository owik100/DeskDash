using DeskDash.Core.Shortcuts;

namespace DeskDash.Core.Platform;

/// <summary>
/// Presses keys on this computer as its keyboard does: the program in front gets them, or Windows for its own shortcuts.
/// Which ones may be pressed is for the caller to know.
/// </summary>
public interface IKeyboard
{
    /// <summary>Presses the keys together and lets them go. Throws <see cref="PlatformException"/> when the system does not take them.</summary>
    void Press(KeyChord keys);
}
