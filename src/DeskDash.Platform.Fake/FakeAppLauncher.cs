using System.Collections.Concurrent;
using DeskDash.Core.Apps;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>A few made-up apps. Starts nothing: one "started" runs from then on, and what was asked is kept for the tests.</summary>
public sealed class FakeAppLauncher : IAppLauncher
{
    /// <summary>One gray pixel, as a PNG.</summary>
    private static readonly byte[] Pixel = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    private readonly ConcurrentQueue<string> _asked = new();
    private readonly ConcurrentDictionary<string, bool> _running = new(StringComparer.Ordinal);

    public const string CalculatorId = AppTarget.StartMenuPrefix + "Fake.Calculator";

    public static string Obs => AppTarget.StartMenuPrefix + "Fake.OBS";

    /// <summary>What was asked, in order: "start target arguments" or "show target".</summary>
    public IReadOnlyList<string> Asked => [.. _asked];

    /// <summary>When set, <see cref="Start"/> and <see cref="Show"/> of a running app throw it.</summary>
    public PlatformException? Problem { get; set; }

    public IReadOnlyList<InstalledApp> Installed() =>
    [
        new("Calculator", CalculatorId),
        new("OBS Studio", Obs),
        new("Web Browser", AppTarget.StartMenuPrefix + "Fake.Browser"),
    ];

    public bool Exists(string target) => AppTarget.KindOf(target) switch
    {
        AppKind.StartMenu => Installed().Any(a => a.Target == target),
        AppKind.File => !target.Contains("missing", StringComparison.OrdinalIgnoreCase),
        _ => false,
    };

    public void SetRunning(string target, bool running) => _running[target] = running;

    public IReadOnlySet<string> Running(IReadOnlyCollection<string> targets) => targets.Where(IsRunning).ToHashSet(StringComparer.Ordinal);

    public bool Show(string target)
    {
        if (!IsRunning(target))
        {
            return false;
        }

        ThrowProblem();
        _asked.Enqueue($"show {target}");
        return true;
    }

    public void Start(string target, string? arguments)
    {
        ThrowProblem();
        _asked.Enqueue($"start {target} {arguments}".TrimEnd());
        _running[target] = true;
    }

    public AppIcon? GetIcon(string target) => Exists(target) ? new AppIcon(Pixel, "image/png") : null;

    private bool IsRunning(string target) => _running.TryGetValue(target, out var running) && running;

    private void ThrowProblem()
    {
        if (Problem is { } problem)
        {
            throw problem;
        }
    }
}
