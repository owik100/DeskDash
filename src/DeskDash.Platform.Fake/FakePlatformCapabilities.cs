using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>Everything is available, except what a test overrides with <see cref="Set"/>.</summary>
public sealed class FakePlatformCapabilities : IPlatformCapabilities
{
    private readonly Dictionary<PlatformFeature, CapabilityStatus> _overrides = [];

    public string Platform => "fake";

    public bool IsElevated => false;

    public CapabilityStatus GetStatus(PlatformFeature feature) =>
        _overrides.GetValueOrDefault(feature, CapabilityStatus.Available);

    public void Set(PlatformFeature feature, CapabilityStatus status) => _overrides[feature] = status;
}
