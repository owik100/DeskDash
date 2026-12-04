using DeskDash.Core.Settings;
using Microsoft.Extensions.Configuration.Json;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The user's settings.json: its configuration layer (<see cref="Source"/>, reloaded when the file changes) and
/// its <see cref="Store"/> for the admin panel's writes.
/// </summary>
public sealed class SettingsFile
{
    public SettingsFile(JsonConfigurationSource source, SettingsStore store)
    {
        Source = source;
        Store = store;
    }

    public JsonConfigurationSource Source { get; }

    public SettingsStore Store { get; }

    public string Path => Store.Path;

    /// <summary>What is wrong with the file (not valid JSON, not an object), or null when it is fine or missing.</summary>
    public string? Check()
    {
        try
        {
            Store.Read();
            return null;
        }
        catch (InvalidDataException ex)
        {
            return ex.Message;
        }
        catch (IOException ex)
        {
            return $"{Path} can't be read: {ex.Message}";
        }
        catch (UnauthorizedAccessException ex)
        {
            return $"{Path} can't be read: {ex.Message}";
        }
    }

    /// <summary>
    /// Settings the panel edits that a later layer (environment variables, command line) also sets: those win over
    /// settings.json, so a value saved there is not used. E.g. "Server.Port" for --Server:Port=5299.
    /// </summary>
    public IReadOnlyList<string> OverriddenSettings(IConfiguration configuration)
    {
        if (configuration is not IConfigurationRoot root)
        {
            return [];
        }

        var providers = root.Providers.ToList();
        var index = providers.FindIndex(p => p is JsonConfigurationProvider json && ReferenceEquals(json.Source, Source));
        if (index < 0)
        {
            return [];
        }

        var later = providers.Skip(index + 1).ToList();
        string[] keys = ["Server:Port", "LibreHardwareMonitor:DataUrl", "Demand:HttpLeaseSeconds"];
        var thresholds = later.Aggregate(Enumerable.Empty<string>(), (k, p) => p.GetChildKeys(k, "Thresholds"))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(k => $"Thresholds:{k}");

        return keys.Where(k => later.Any(p => p.TryGet(k, out _)))
            .Concat(thresholds)
            .Select(k => k.Replace(':', '.'))
            .ToList();
    }

    /// <summary>
    /// Threshold keys set by the other configuration layers (appsettings.json, environment, command line), so a
    /// threshold removed in the panel can be written as "off" to hide such a default.
    /// </summary>
    public IReadOnlyCollection<string> ThresholdsOutsideTheFile(IConfiguration configuration)
    {
        if (configuration is not IConfigurationRoot root)
        {
            return [];
        }

        return root.Providers
            .Where(p => p is not JsonConfigurationProvider json || !ReferenceEquals(json.Source, Source))
            .Aggregate(Enumerable.Empty<string>(), (keys, provider) => provider.GetChildKeys(keys, "Thresholds"))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }
}

/// <summary>
/// The address the server listens on since it started: from "Server" (<see cref="Port"/>),
/// unless --urls or ASPNETCORE_URLS give one (<see cref="Override"/>; Visual Studio sets it from launchSettings.json).
/// Changes to "Server" apply after a restart.
/// </summary>
public sealed record ListenSettings(int Port, string? Override);
