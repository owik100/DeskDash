using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Apps;

/// <param name="Id">Made up when it was added; a widget keeps only this.</param>
/// <param name="Target">What is started (<see cref="AppTarget"/>).</param>
/// <param name="Arguments">Command line arguments for a program or a batch file; null for none.</param>
public sealed record SavedApp(
    string Id,
    string Name,
    string Target,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Arguments = null) : ISavedItem
{
    /// <summary>Checked when it was added or read.</summary>
    [JsonIgnore]
    public AppKind Kind => AppTarget.KindOf(Target)!.Value;
}

/// <summary>
/// The apps and web pages a device may open on this computer, kept in apps.json: { "apps": [ { "id", "name", "target",
/// "arguments"? } ] }. The user adds them in the panel, on this computer; a device sends only an id, so it can start
/// nothing else.
/// </summary>
public sealed class AppList(string path, ILogger<AppList> logger) : SavedList<SavedApp>(path, "apps", Max, logger)
{
    public const int Max = 50;

    public const int MaxNameLength = 64;

    public const int MaxArgumentsLength = 1000;

    /// <summary>Adds the app; the same one with the same arguments already there is returned as it is. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="ArgumentException">The target may not be started.</exception>
    /// <exception cref="InvalidDataException">apps.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">apps.json can't be written.</exception>
    public SavedApp? Add(string name, string target, string? arguments = null)
    {
        if (AppTarget.KindOf(target) is null)
        {
            throw new ArgumentException("Only apps of the Start menu, full paths and web pages can be opened.", nameof(target));
        }

        arguments = CleanArguments(target, arguments);
        return All().FirstOrDefault(a => a.Target.Equals(target, StringComparison.OrdinalIgnoreCase) && a.Arguments == arguments)
            ?? Add(new SavedApp(Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(6)), CleanName(name), target, arguments));
    }

    /// <summary>Changes its name and arguments. Null when there is no such app.</summary>
    /// <exception cref="InvalidDataException">apps.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">apps.json can't be written.</exception>
    public SavedApp? Change(string id, string name, string? arguments) =>
        Change(id, app => app with { Name = CleanName(name), Arguments = CleanArguments(app.Target, arguments) });

    protected override IEnumerable<SavedApp> Read(string text)
    {
        var apps = JsonSerializer.Deserialize<AppsFile>(text, JsonOptions)?.Apps ?? [];
        return apps.Any(a => a is null || string.IsNullOrEmpty(a.Id) || string.IsNullOrEmpty(a.Name) || AppTarget.KindOf(a.Target) is null)
            ? throw new JsonException("Every app needs an id, a name and a target that is an app of the Start menu, a full path or a web page.")
            : apps;
    }

    protected override void Write(Stream stream, IReadOnlyList<SavedApp> items) => JsonSerializer.Serialize(stream, new AppsFile(items), JsonOptions);

    private static string CleanName(string name)
    {
        var clean = new string([.. name.Select(c => char.IsControl(c) ? ' ' : c)]).Trim();
        if (clean.Length > MaxNameLength)
        {
            clean = clean[..MaxNameLength].TrimEnd();
        }

        return clean.Length == 0 ? "App" : clean;
    }

    private static string? CleanArguments(string target, string? arguments) =>
        AppTarget.TakesArguments(target) && !string.IsNullOrWhiteSpace(arguments) ? arguments.Trim() : null;

    private sealed record AppsFile(IReadOnlyList<SavedApp>? Apps);
}
