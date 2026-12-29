using System.Globalization;
using System.Text.Json.Nodes;

namespace DeskDash.Core.Platform;

/// <summary>Calendars other programs publish in the iCalendar format (ICS): Google, Outlook, iCloud, Nextcloud.</summary>
public interface ICalendarSource
{
    /// <summary>The events of last month, this one and the next three. Throws <see cref="CalendarException"/> when there is no answer or it is no calendar.</summary>
    Task<CalendarReport> GetAsync(Uri address, CancellationToken cancellationToken);
}

/// <summary>There is no calendar to read; the message says why, for the log and the panel, never with the address.</summary>
public sealed class CalendarException(string message, Exception? inner = null) : OnlineException(message, inner);

/// <param name="Title">What the calendar calls itself, or its host.</param>
/// <param name="Events">By their time, those of whole days before the others of the day.</param>
/// <param name="From">The first day all the events are known of.</param>
/// <param name="Until">The day after the last one.</param>
public sealed record CalendarReport(string Title, IReadOnlyList<CalendarEvent> Events, DateOnly? From = null, DateOnly? Until = null)
{
    /// <summary>
    /// The value of the calendar's data key, without its address. An event at a time has "start" and "end" in Unix
    /// seconds; one of whole days "day" and "until" ("2026-12-24", the day after its last), as it has no time zone.
    /// "from" and "until" of the calendar say which days are known: one without events outside them is not a free one.
    /// </summary>
    /// <param name="at">When the calendar was read.</param>
    public JsonObject ToJson(DateTimeOffset at)
    {
        var json = new JsonObject { ["at"] = at.ToUnixTimeSeconds(), ["title"] = Title };
        if (From is { } from && Until is { } until)
        {
            json["from"] = Text(from);
            json["until"] = Text(until);
        }

        json["events"] = new JsonArray([.. Events.Select(ToJson)]);
        return json;
    }

    private static string Text(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static JsonObject ToJson(CalendarEvent e)
    {
        var json = new JsonObject { ["title"] = e.Title };
        if (e is { Day: { } day, Until: { } until })
        {
            json["day"] = Text(day);
            json["until"] = Text(until);
        }
        else
        {
            json["start"] = e.Start.ToUnixTimeSeconds();
            json["end"] = e.End.ToUnixTimeSeconds();
        }

        if (e.Place is { } place)
        {
            json["place"] = place;
        }

        return json;
    }
}

/// <param name="Start">Of an event of whole days: midnight of the first here, for the order.</param>
/// <param name="Day">The first day; only of an event of whole days.</param>
/// <param name="Until">The day after the last.</param>
public sealed record CalendarEvent(string Title, DateTimeOffset Start, DateTimeOffset End, string? Place = null, DateOnly? Day = null, DateOnly? Until = null);
