using DeskDash.Core.Calendars;
using DeskDash.Core.Platform;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// /api/admin/calendars: the calendars a widget can show, added by their address in the panel's editor. The address is
/// taken but never given back: whoever has it can read the calendar.
/// </summary>
public static class AdminCalendarsEndpoints
{
    private const int MaxBodyBytes = 8 * 1024;

    public static void MapCalendars(this IEndpointRouteBuilder group)
    {
        group.MapGet("/calendars", (CalendarList calendars) => calendars.All().Select(Dto))
            .WithName("GetCalendars")
            .WithSummary("The calendars added so far, each with the data key of its events; of the address only the host")
            .Produces<IEnumerable<CalendarDto>>();

        group.MapPost("/calendars", AddAsync)
            .WithName("AddCalendar")
            .WithSummary("Add a calendar by its address in the iCal (ICS) format")
            .WithDescription("{ \"url\": \"https://calendar.example.com/private-abc/basic.ics\" }, webcal:// too. The calendar is read once, to see that it is one and what it is called.")
            .Produces<CalendarDto>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);

        group.MapDelete("/calendars/{id}", Remove)
            .WithName("RemoveCalendar")
            .WithSummary("Forget a calendar; a widget that shows it has nothing new from then on")
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorDto>(StatusCodes.Status404NotFound)
            .Produces<ErrorDto>(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> AddAsync(HttpRequest request, CalendarList calendars, ICalendarSource source, CancellationToken cancellationToken)
    {
        var (body, refusal) = await RequestBody.ReadJsonAsync<AddCalendarDto>(request, MaxBodyBytes, "{ \"url\": \"https://example.com/calendar.ics\" }", cancellationToken);
        if (refusal is not null)
        {
            return refusal;
        }

        if (WebAddress.Parse(body!.Url) is not { } address)
        {
            return Results.BadRequest(new ErrorDto("This is not the address of a calendar."));
        }

        try
        {
            var report = await source.GetAsync(address, cancellationToken);
            return calendars.Add(address, report.Title) is { } calendar
                ? Results.Ok(Dto(calendar))
                : Results.Conflict(new ErrorDto($"There are {CalendarList.Max} calendars already: remove one first."));
        }
        catch (CalendarException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static IResult Remove(string id, CalendarList calendars)
    {
        try
        {
            return calendars.Remove(id) ? Results.NoContent() : Results.NotFound(new ErrorDto($"No calendar with id '{id}'."));
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
        {
            return Results.Conflict(new ErrorDto(ex.Message));
        }
    }

    private static CalendarDto Dto(SavedCalendar calendar) => new(calendar.Id, calendar.Name, calendar.Host, calendar.Key, calendar.Address is null);
}
