using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up plans for every day; nothing is asked on the internet. Every address has a calendar, but one with "nothing" in
/// it. Set <see cref="Fixed"/> to answer something else in tests, or to fail.
/// </summary>
public sealed class FakeCalendarSource(TimeProvider time) : ICalendarSource
{
    private int _requests;

    /// <summary>When set, <see cref="GetAsync"/> returns what it returns, and throws what it throws.</summary>
    public Func<Uri, CalendarReport>? Fixed { get; set; }

    /// <summary>How many times <see cref="GetAsync"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public Task<CalendarReport> GetAsync(Uri address, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        try
        {
            return Task.FromResult(Fixed is { } answer ? answer(address) : MadeUp(address));
        }
        catch (Exception ex)
        {
            return Task.FromException<CalendarReport>(ex);
        }
    }

    private CalendarReport MadeUp(Uri address)
    {
        if (address.AbsoluteUri.Contains("nothing", StringComparison.Ordinal))
        {
            throw new CalendarException($"{address.Host} did not answer with a calendar in the iCal (ICS) format.");
        }

        var today = new DateTimeOffset(time.GetUtcNow().Date, TimeSpan.Zero);
        return new CalendarReport($"Plans of {address.Host}", Enumerable.Range(0, 14).SelectMany(i => Day(today.AddDays(i), i)).ToList(), DateOnly.FromDateTime(today.Date), DateOnly.FromDateTime(today.Date).AddDays(14));
    }

    private static IEnumerable<CalendarEvent> Day(DateTimeOffset day, int i)
    {
        if (i % 5 == 2)
        {
            var date = DateOnly.FromDateTime(day.Date);
            yield return new CalendarEvent("Day off", day, day.AddDays(1), null, date, date.AddDays(1));
        }

        yield return new CalendarEvent("Team meeting", day.AddHours(9), day.AddHours(9.5), "Room 2");
        yield return new CalendarEvent(i % 2 == 0 ? "Gym" : "Piano lesson", day.AddHours(18), day.AddHours(19));
    }
}
