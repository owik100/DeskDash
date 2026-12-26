using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Modules.Online;

/// <summary>Reads calendars from the sites that publish them.</summary>
public sealed class CalendarReader : ICalendarSource, IDisposable
{
    /// <summary>A calendar comes with all its years, descriptions included.</summary>
    private const int MaxResponseBytes = 20 * 1024 * 1024;

    private readonly SiteReader<CalendarFile> _sites;
    private readonly TimeProvider _time;

    /// <param name="handler">For tests; null uses a normal connection.</param>
    /// <param name="timeout">For tests; 30 seconds when left out, as a big calendar takes its site a while.</param>
    public CalendarReader(TimeProvider time, HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        _time = time;
        _sites = new SiteReader<CalendarFile>(
            "text/calendar, */*;q=0.5",
            MaxResponseBytes,
            (message, inner) => new CalendarException(message, inner),
            handler,
            timeout ?? TimeSpan.FromSeconds(30));
    }

    public void Dispose() => _sites.Dispose();

    public async Task<CalendarReport> GetAsync(Uri address, CancellationToken cancellationToken)
    {
        // An unchanged file still makes a new report: the days have moved on.
        var file = await _sites.GetAsync(address, answer => Open(address, answer), cancellationToken);
        return CalendarParser.Report(file, _time.GetUtcNow(), _time.LocalTimeZone);
    }

    private CalendarFile Open(Uri address, SiteReader<CalendarFile>.Answer answer) =>
        CalendarParser.Open(Encoding.UTF8.GetString(answer.Body ?? []), address.Host, DateOnly.FromDateTime(_time.GetLocalNow().DateTime))
        ?? throw new CalendarException(answer.MediaType == "text/html"
            ? $"{address.Host} answered with a web page, not a calendar. Paste the address in the iCal (ICS) format."
            : $"{address.Host} did not answer with a calendar in the iCal (ICS) format.");
}
