using DeskDash.Core.Platform;

namespace DeskDash.Core.Input;

/// <summary>
/// The mouse of this computer in the hands of devices. It remembers which buttons each of them holds, so one that goes away
/// in the middle of a drag leaves none down.
/// </summary>
public sealed class MouseControl(IMouse mouse)
{
    /// <summary>At most this many steps at once.</summary>
    public const int MaxSteps = 64;

    /// <summary>The furthest one step goes, px or parts of a notch.</summary>
    public const int MaxDistance = 4000;

    private readonly Dictionary<string, HashSet<MouseButton>> _held = [];
    private readonly Lock _gate = new();

    /// <summary>Does the steps for the client. A button it holds is not pressed again, and one it does not hold is not let go.</summary>
    /// <exception cref="PlatformException">The system does not take them, or may not.</exception>
    public void Do(string clientId, IReadOnlyList<MouseStep> steps)
    {
        lock (_gate)
        {
            if (!_held.TryGetValue(clientId, out var held))
            {
                _held[clientId] = held = [];
            }

            try
            {
                mouse.Do([.. steps.Where(s => s.Kind switch
                {
                    MouseStepKind.Press => held.Add(s.Button),
                    MouseStepKind.Release => held.Remove(s.Button),
                    _ => true,
                }).Select(s => s with { X = Limited(s.X), Y = Limited(s.Y) })]);
            }
            finally
            {
                if (held.Count == 0)
                {
                    _held.Remove(clientId);
                }
            }
        }
    }

    /// <summary>Lets go of what the client holds: it is gone, or may not use the mouse any more.</summary>
    public void Release(string clientId)
    {
        lock (_gate)
        {
            if (!_held.Remove(clientId, out var held))
            {
                return;
            }

            try
            {
                mouse.Do([.. held.Select(button => new MouseStep(MouseStepKind.Release, Button: button))]);
            }
            catch (PlatformException)
            {
                // Nobody is there to be told.
            }
        }
    }

    private static int Limited(int distance) => Math.Clamp(distance, -MaxDistance, MaxDistance);
}
