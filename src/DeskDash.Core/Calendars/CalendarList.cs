using System.Text.Json;
using System.Text.RegularExpressions;
using DeskDash.Core.Feeds;
using DeskDash.Core.Platform;
using DeskDash.Core.Settings;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Calendars;

/// <param name="Id">Made from the address, so the same calendar added again has the same data key.</param>
/// <param name="Name">What the calendar called itself when it was added.</param>
/// <param name="Host">The site it is on, all of the address that may be shown.</param>
/// <param name="Address">Null when it can't be decrypted: the file comes from another computer or user. Add the calendar again.</param>
public sealed record SavedCalendar(string Id, string Name, string Host, Uri? Address) : ISavedItem
{
    /// <summary>The data key of its events, "calendar.1f0a22b3c4d5.events".</summary>
    public string Key => $"calendar.{Id}.events";

    // Not in a log by accident.
    public override string ToString() => $"{Name} ({Host})";
}

/// <summary>
/// The calendars the user added, kept in calendars.json: { "calendars": [ { "id", "name", "host", "secret" } ] }. Whoever
/// has the address of a private calendar can read all of it, so it is kept encrypted and leaves neither the server nor
/// this list: the panel gets the host.
/// </summary>
public sealed partial class CalendarList(string path, ISecretProtector protector, ILogger<CalendarList> logger)
    : SavedList<SavedCalendar>(path, "calendars", Max, logger)
{
    public const int Max = 30;

    /// <summary>What is in the file, by id: an address that can't be decrypted here is written back as it was.</summary>
    private readonly Dictionary<string, string> _secrets = new(StringComparer.Ordinal);

    /// <summary>Adds the calendar; one with this address already there is returned as it is. Null when there are <see cref="Max"/>.</summary>
    /// <exception cref="InvalidDataException">calendars.json can't be read; it is left as it is.</exception>
    /// <exception cref="IOException">calendars.json can't be written.</exception>
    public SavedCalendar? Add(Uri address, string name) =>
        Add(new SavedCalendar(Feed.IdOf(address), name, address.Host, address), replace: known => known.Address is null);

    /// <summary>The id in a data key; false for a key of something else.</summary>
    public static bool TryParseKey(string key, out string id)
    {
        var match = KeyRegex().Match(key);
        id = match.Groups["id"].Value;
        return match.Success;
    }

    protected override IEnumerable<SavedCalendar> Read(string text)
    {
        var entries = JsonSerializer.Deserialize<CalendarsFile>(text, JsonOptions)?.Calendars ?? [];
        if (entries.Any(e => e is null || !TryParseKey($"calendar.{e.Id}.events", out _) || string.IsNullOrEmpty(e.Name) || string.IsNullOrEmpty(e.Secret)))
        {
            throw new JsonException("Every calendar needs an id of 12 characters, a name and a secret.");
        }

        foreach (var entry in entries)
        {
            _secrets[entry.Id] = entry.Secret;
        }

        return entries.Select(e => new SavedCalendar(e.Id, e.Name, e.Host ?? "", Uri.TryCreate(protector.Unprotect(e.Secret), UriKind.Absolute, out var address) ? address : null)).ToList();
    }

    protected override void Write(Stream stream, IReadOnlyList<SavedCalendar> items) => JsonSerializer.Serialize(
        stream,
        new CalendarsFile([.. items.Select(c => new Entry(c.Id, c.Name, c.Host, c.Address is { } address ? protector.Protect(address.AbsoluteUri) : _secrets[c.Id]))]),
        JsonOptions);

    [GeneratedRegex(@"^calendar\.(?<id>[0-9a-f]{12})\.events\z", RegexOptions.ExplicitCapture)]
    private static partial Regex KeyRegex();

    private sealed record CalendarsFile(IReadOnlyList<Entry>? Calendars);

    private sealed record Entry(string Id, string Name, string? Host, string Secret);
}
