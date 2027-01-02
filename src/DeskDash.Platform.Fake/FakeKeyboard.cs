using System.Collections.Concurrent;
using DeskDash.Core.Platform;
using DeskDash.Core.Shortcuts;

namespace DeskDash.Platform.Fake;

/// <summary>Presses nothing: what was asked is kept for the tests.</summary>
public sealed class FakeKeyboard : IKeyboard
{
    private readonly ConcurrentQueue<string> _pressed = new();

    /// <summary>"Ctrl+C", in order.</summary>
    public IReadOnlyList<string> Pressed => [.. _pressed];

    /// <summary>When set, <see cref="Press"/> throws it.</summary>
    public PlatformException? Problem { get; set; }

    public void Press(KeyChord keys)
    {
        if (Problem is { } problem)
        {
            throw problem;
        }

        _pressed.Enqueue(keys.ToString());
    }
}
