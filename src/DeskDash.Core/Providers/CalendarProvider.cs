using System.Text.Json.Nodes;
using DeskDash.Core.Calendars;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>calendar.&lt;id&gt;.events: last month to the third after this one of every calendar someone watches, each read on its own.</summary>
public sealed class CalendarProvider(
    ICalendarSource source, CalendarList calendars, IDataStore store, DemandTracker demand, TimeProvider time, ILogger<CalendarProvider> logger)
    : WatchedKeysProvider<string>(new("Calendars", Interval, MaxAge, MaxCalendars), store, demand, time, logger)
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    /// <summary>Long: plans for the next weeks seldom change, and a weekend without the internet should not hide them.</summary>
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(3);

    /// <summary>The app counts with it too (mobile/lib/online-keys.ts).</summary>
    public const int MaxCalendars = 20;

    protected override bool TryParse(string key, out string item) => CalendarList.TryParseKey(key, out item);

    protected override async Task<IReadOnlyDictionary<string, JsonObject>> FetchAsync(IReadOnlyList<string> items, CancellationToken cancellationToken)
    {
        var values = new Dictionary<string, JsonObject>();
        foreach (var id in items)
        {
            // A dashboard from another PC can name a calendar that was never added here.
            var calendar = calendars.Find(id) ?? throw new CalendarException("The calendar is not in calendars.json: it was removed, or added on another PC.");
            var address = calendar.Address ?? throw new CalendarException($"The address of the calendar {calendar} was saved by another user or on another PC: add the calendar again.");
            values[id] = (await source.GetAsync(address, cancellationToken)).ToJson(Time.GetUtcNow());
        }

        return values;
    }
}
