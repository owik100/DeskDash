using System.Collections.Concurrent;
using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>Everything is available, except what a test overrides with <see cref="Set"/>.</summary>
public sealed class FakePlatformCapabilities : IPlatformCapabilities
{
    private readonly ConcurrentDictionary<PlatformFeature, CapabilityStatus> _overrides = new(); // tests change it while the server reads it

    public string Platform => "fake";

    public bool IsElevated => false;

    public CapabilityStatus GetStatus(PlatformFeature feature) =>
        _overrides.GetValueOrDefault(feature, CapabilityStatus.Available);

    public void Set(PlatformFeature feature, CapabilityStatus status) => _overrides[feature] = status;
}
