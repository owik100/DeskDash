using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>Moves nothing: what was asked is kept for the tests.</summary>
public sealed class FakeMouse : IMouse
{
    private readonly Lock _gate = new();
    private readonly List<MouseStep> _steps = [];

    /// <summary>Every step, in order.</summary>
    public IReadOnlyList<MouseStep> Steps
    {
        get
        {
            lock (_gate)
            {
                return [.. _steps];
            }
        }
    }

    /// <summary>When set, <see cref="Do"/> throws it.</summary>
    public PlatformException? Problem { get; set; }

    public void Do(IReadOnlyList<MouseStep> steps)
    {
        if (Problem is { } problem)
        {
            throw problem;
        }

        lock (_gate)
        {
            _steps.AddRange(steps);
        }
    }
}
