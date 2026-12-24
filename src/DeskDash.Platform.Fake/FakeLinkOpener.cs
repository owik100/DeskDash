using System.Collections.Concurrent;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>Opens nothing: keeps the addresses, for the tests.</summary>
public sealed class FakeLinkOpener : ILinkOpener
{
    private readonly ConcurrentQueue<Uri> _opened = new();

    /// <summary>In the order they were opened.</summary>
    public IReadOnlyList<Uri> Opened => [.. _opened];

    /// <summary>When set, <see cref="Open"/> throws it.</summary>
    public PlatformException? Problem { get; set; }

    public void Open(Uri address)
    {
        if (Problem is { } problem)
        {
            throw problem;
        }

        _opened.Enqueue(address);
    }
}
