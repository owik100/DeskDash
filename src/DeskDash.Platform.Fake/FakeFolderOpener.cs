using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>Opens nothing: remembers the folders asked for, so tests can check them without starting Explorer.</summary>
public sealed class FakeFolderOpener : IFolderOpener
{
    private readonly Lock _gate = new();
    private readonly List<string> _opened = [];

    public IReadOnlyList<string> Opened
    {
        get
        {
            lock (_gate)
            {
                return [.. _opened];
            }
        }
    }

    public void Open(string path)
    {
        lock (_gate)
        {
            _opened.Add(path);
        }
    }
}
