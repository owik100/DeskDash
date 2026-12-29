using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Ical.Net;
using Ical.Net.DataTypes;
using Ical.Net.Evaluation;
using Calendar = Ical.Net.Calendar;
using CalendarEvent = DeskDash.Core.Platform.CalendarEvent;
using CalendarReport = DeskDash.Core.Platform.CalendarReport;

namespace DeskDash.Modules.Online;

/// <param name="Series">The events of last month and later, as text; a repeated one with its changed days, so each entry can be read by itself.</param>
internal sealed record CalendarFile(string Title, IReadOnlyList<string> Series);

/// <summary>
/// Calendars in the iCalendar format. Repeating, its exceptions and the time zones are Ical.Net's work. It gets one event
/// at a time and only those that can still come: with a whole calendar one event it can't read would lose all the others,
/// and years of past ones would be read every time.
/// </summary>
internal static partial class CalendarParser
{
    /// <summary>How many whole months after this one are sent, for the pages of the widget; before it one.</summary>
    public const int Months = 3;

    /// <summary>Of those to come, and as many of the past ones.</summary>
    public const int MaxEvents = 300;
    public const int MaxText = 200;

    /// <summary>
    /// An event without its end in the file could still go on after so many days; also covers time zones, as the days are
    /// compared before those are known.
    /// </summary>
    private const int Margin = 2;

    /// <summary>The most times one event is repeated in these months, many a day included.</summary>
    private const int MaxOfOne = 1000;

    private const string NoTitle = "(No title)";

    /// <summary>What a rule such as "every 31 February" may try before it is given up.</summary>
    private static readonly EvaluationOptions Options = new() { MaxUnmatchedIncrementsLimit = 1000 };

    /// <summary>The events of the file from last month on. Null when it is no calendar.</summary>
    public static CalendarFile? Open(string text, string host, DateOnly today)
    {
        string? title = null;
        var isCalendar = false;
        var events = new List<(string Uid, string Text)>();
        List<string>? lines = null;
        var inner = 0;
        foreach (var line in Unfolded(text))
        {
            if (lines is null)
            {
                isCalendar |= Is(line, "BEGIN:VCALENDAR");
                if (Is(line, "BEGIN:VEVENT"))
                {
                    lines = [];
                }
                else if (title is null && NameOf(line) == "X-WR-CALNAME")
                {
                    title = Unescaped(ValueOf(line));
                }
            }
            else if (inner == 0 && Is(line, "END:VEVENT"))
            {
                if (CanCome(lines, today))
                {
                    var uid = lines.Find(l => NameOf(l) == "UID") is { } found ? ValueOf(found) : $"none {events.Count}";
                    events.Add((uid, $"BEGIN:VEVENT\r\n{string.Join("\r\n", lines)}\r\nEND:VEVENT\r\n"));
                }

                lines = null;
            }
            // Its alarms, which have triggers and descriptions of their own.
            else if (line.StartsWith("BEGIN:", StringComparison.OrdinalIgnoreCase))
            {
                inner++;
            }
            else if (line.StartsWith("END:", StringComparison.OrdinalIgnoreCase))
            {
                inner--;
            }
            else if (inner == 0 && Kept.Contains(NameOf(line)))
            {
                lines.Add(WithKnownZone(line));
            }
        }

        return isCalendar
            ? new(title is { Length: > 0 } ? title : host, [.. events.GroupBy(e => e.Uid).Select(g => string.Concat(g.Select(e => e.Text)))])
            : null;
    }

    /// <summary>The events of last month to the third after this one, by their time.</summary>
    /// <param name="local">The time zone of this computer: of whole days, and of events that name none.</param>
    public static CalendarReport Report(CalendarFile file, DateTimeOffset now, TimeZoneInfo local)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, local).DateTime);
        var midnight = At(today.ToDateTime(TimeOnly.MinValue), local);
        var all = InOrder(file.Series.SelectMany(series => Occurrences(series, today, local)), local).ToLookup(e =>
            e.Until is { } until ? until > today : e.End > midnight || e.Start >= midnight);
        // A busy month behind takes no room from what is to come. The days of those left out are not said to be known.
        var (behind, ahead) = (all[false].ToList(), all[true].ToList());
        return new CalendarReport(
            file.Title,
            [.. InOrder(behind.TakeLast(MaxEvents).Concat(ahead.Take(MaxEvents)), local)],
            behind.Count > MaxEvents ? DayOf(behind[^(MaxEvents + 1)], local).AddDays(1) : FirstDay(today),
            ahead.Count > MaxEvents ? DayOf(ahead[MaxEvents], local) : EndDay(today));
    }

    private static IEnumerable<CalendarEvent> InOrder(IEnumerable<CalendarEvent> events, TimeZoneInfo local) =>
        events.OrderBy(e => DayOf(e, local))
            .ThenBy(e => e.Day is null)
            .ThenBy(e => e.Start)
            .ThenBy(e => e.Title, StringComparer.Ordinal);

    private static DateOnly DayOf(CalendarEvent e, TimeZoneInfo local) => e.Day ?? DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(e.Start, local).DateTime);

    private static List<CalendarEvent> Occurrences(string series, DateOnly today, TimeZoneInfo local)
    {
        try
        {
            var calendar = Calendar.Load($"BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{series}END:VCALENDAR\r\n");
            var first = FirstDay(today);
            var last = EndDay(today);
            var midnight = At(first.ToDateTime(TimeOnly.MinValue), local);
            var end = At(last.ToDateTime(TimeOnly.MinValue), local);
            // A little more on both sides: the library compares events without a zone as if they were in UTC.
            return calendar!.GetOccurrences<Ical.Net.CalendarComponents.CalendarEvent>(new CalDateTime(first.AddDays(-Margin)), Options)
                .TakeWhile(o => o.Period.StartTime.Date < last.AddDays(Margin))
                .Take(MaxOfOne)
                .Select(o => Event(o, local))
                .OfType<CalendarEvent>()
                .Where(e => e is { Day: { } day, Until: { } until } ? until > first && day < last : (e.End > midnight || e.Start >= midnight) && e.Start < end)
                .ToList();
        }
        // Whatever the library makes of one odd event (it throws many kinds), the others stay.
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            return [];
        }
    }

    private static CalendarEvent? Event(Occurrence occurrence, TimeZoneInfo local)
    {
        var source = (Ical.Net.CalendarComponents.CalendarEvent)occurrence.Source;
        if (string.Equals(source.Status, "CANCELLED", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var title = Short(source.Summary) ?? NoTitle;
        var place = Short(source.Location);
        var (from, to) = (occurrence.Period.StartTime, occurrence.Period.EffectiveEndTime ?? occurrence.Period.StartTime);
        if (!from.HasTime)
        {
            var until = to.Date > from.Date ? to.Date : from.Date.AddDays(1);
            return new(title, At(from.Date.ToDateTime(TimeOnly.MinValue), local), At(until.ToDateTime(TimeOnly.MinValue), local), place, from.Date, until);
        }

        var (start, end) = (Moment(from, local), Moment(to, local));
        return new(title, start, end < start ? start : end, place);
    }

    private static DateTimeOffset Moment(CalDateTime time, TimeZoneInfo local) =>
        time.IsFloating ? At(time.Value, local) : new DateTimeOffset(DateTime.SpecifyKind(time.AsUtc, DateTimeKind.Utc));

    /// <summary>What the clock on the wall here shows as a moment; also in the hour that a change of the clocks skips.</summary>
    private static DateTimeOffset At(DateTime wall, TimeZoneInfo local)
    {
        var time = DateTime.SpecifyKind(wall, DateTimeKind.Unspecified);
        return new DateTimeOffset(time, local.GetUtcOffset(time)).ToUniversalTime();
    }

    private static string? Short(string? text)
    {
        var line = Spaces().Replace(text ?? "", " ").Trim();
        if (line.Length <= MaxText)
        {
            return line.Length == 0 ? null : line;
        }

        // Not between the two halves of an emoji.
        var end = char.IsHighSurrogate(line[MaxText - 2]) ? MaxText - 2 : MaxText - 1;
        return line[..end].TrimEnd() + "…";
    }

    /// <summary>The properties that say what and when. The rest (descriptions, guests) is never read, so it can't be sent.</summary>
    private static readonly HashSet<string> Kept = new(StringComparer.Ordinal)
    {
        "UID", "DTSTAMP", "DTSTART", "DTEND", "DURATION", "RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "SEQUENCE", "SUMMARY", "LOCATION", "STATUS",
    };

    /// <summary>The first of last month.</summary>
    private static DateOnly FirstDay(DateOnly today) => new DateOnly(today.Year, today.Month, 1).AddMonths(-1);

    /// <summary>The day after the last that is sent.</summary>
    private static DateOnly EndDay(DateOnly today) => new DateOnly(today.Year, today.Month, 1).AddMonths(Months + 1);

    /// <summary>Whether an event can be of last month or later: not one long over, nor a rule no calendar of a person has (every second).</summary>
    private static bool CanCome(List<string> lines, DateOnly today)
    {
        var rule = lines.Find(l => NameOf(l) == "RRULE");
        if (rule is not null && Often().IsMatch(rule))
        {
            return false;
        }

        if (!lines.Exists(l => NameOf(l) == "DTSTART"))
        {
            return false;
        }

        // How long it goes on, or that it repeats, is not in the dates: the library finds out.
        if (rule is not null || lines.Exists(l => NameOf(l) is "RDATE" or "DURATION"))
        {
            return true;
        }

        var dates = lines.Where(l => NameOf(l) is "DTSTART" or "DTEND" or "RECURRENCE-ID").Select(l => DayOf(ValueOf(l))).ToList();
        return dates.Exists(d => d is null || d >= FirstDay(today).AddDays(-Margin));
    }

    private static DateOnly? DayOf(string value) =>
        value.Length >= 8 && DateOnly.TryParseExact(value.AsSpan(0, 8), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day : null;

    /// <summary>
    /// The line without a time zone nobody knows ("Customized Time Zone" of Outlook), which the library throws on: the
    /// time is then of the time zone here, most likely the one it was made in.
    /// </summary>
    private static string WithKnownZone(string line)
    {
        var zone = Zone().Match(line);
        return zone.Success && zone.Index < line.IndexOf(ValueOf(line), StringComparison.Ordinal) && !IsKnown(zone.Groups["id"].Value.Trim('"'))
            ? line.Remove(zone.Index, zone.Length)
            : line;
    }

    private static bool IsKnown(string zone)
    {
        try
        {
            return TimeZoneResolvers.Default(zone) is not null;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    /// <summary>The lines as they were before they were cut to 75 characters: one that starts with a space goes on the last.</summary>
    private static IEnumerable<string> Unfolded(string text)
    {
        var line = new StringBuilder();
        using var reader = new StringReader(text);
        while (reader.ReadLine() is { } part)
        {
            if (part.Length > 0 && (part[0] is ' ' or '\t'))
            {
                line.Append(part, 1, part.Length - 1);
                continue;
            }

            if (line.Length > 0)
            {
                yield return line.ToString();
            }

            line.Clear().Append(part);
        }

        if (line.Length > 0)
        {
            yield return line.ToString();
        }
    }

    private static bool Is(string line, string what) => line.AsSpan().TrimEnd().Equals(what, StringComparison.OrdinalIgnoreCase);

    /// <summary>"DTSTART" of "DTSTART;TZID=Europe/Warsaw:20261224T090000".</summary>
    private static string NameOf(string line)
    {
        var end = line.AsSpan().IndexOfAny(';', ':');
        return end < 0 ? "" : line[..end].ToUpperInvariant();
    }

    /// <summary>What is after the first colon that is not in quotes.</summary>
    private static string ValueOf(string line)
    {
        var quoted = false;
        for (var i = 0; i < line.Length; i++)
        {
            if (line[i] == '"')
            {
                quoted = !quoted;
            }
            else if (line[i] == ':' && !quoted)
            {
                return line[(i + 1)..];
            }
        }

        return "";
    }

    private static string Unescaped(string text) => Short(Escaped().Replace(text, m => m.Value is "\\n" or "\\N" ? " " : m.Value[1..])) ?? "";

    [GeneratedRegex(@"FREQ=(SECONDLY|MINUTELY|HOURLY)", RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex Often();

    [GeneratedRegex(@";TZID=(?<id>""[^""]*""|[^:;]*)", RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex Zone();

    [GeneratedRegex(@"\\.")]
    private static partial Regex Escaped();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
