using DeskDash.Core.Platform;

namespace DeskDash.Server.Api.Admin;

/// <summary>GET /api/admin/weather/places: the search for a weather widget's city in the panel's editor.</summary>
public static class AdminWeatherEndpoints
{
    /// <summary>One letter matches nothing useful, and asking the service for it is a waste.</summary>
    private const int MinNameLength = 2;
    private const int MaxNameLength = 100;

    public static void MapWeather(this IEndpointRouteBuilder group)
    {
        group.MapGet("/weather/places", FindPlacesAsync)
            .WithName("FindWeatherPlaces")
            .WithSummary("Places by name, each with the data key of its weather")
            .WithDescription("name: at least 2 letters. lang: two letters, the language of the names where known (\"en\"). Asks Open-Meteo.")
            .Produces<IReadOnlyList<WeatherPlaceDto>>()
            .Produces<ErrorDto>(StatusCodes.Status400BadRequest)
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);
    }

    private static async Task<IResult> FindPlacesAsync(string? name, string? lang, IWeatherSource weather, CancellationToken cancellationToken)
    {
        var text = name?.Trim() ?? "";
        if (text.Length > MaxNameLength)
        {
            return Results.BadRequest(new ErrorDto($"The name is longer than {MaxNameLength} characters."));
        }

        if (text.Length < MinNameLength)
        {
            return Results.Ok(Array.Empty<WeatherPlaceDto>());
        }

        try
        {
            var language = lang is { Length: 2 } && lang.All(char.IsAsciiLetter) ? lang.ToLowerInvariant() : "en";
            var found = await weather.FindAsync(text, language, cancellationToken);
            return Results.Ok(found.Select(p => new WeatherPlaceDto(p.Name, p.Region, p.Country, p.Place.Key)).ToList());
        }
        catch (WeatherException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
    }
}
