using DeskDash.Core.Platform;

namespace DeskDash.Server.Api.Admin;

/// <summary>GET /api/admin/rates/...: what a widget of rates can show, for the panel's editor.</summary>
public static class AdminRatesEndpoints
{
    public static void MapRates(this IEndpointRouteBuilder group)
    {
        group.MapGet("/rates/currencies", () => Currencies.All.Select(c => new CurrencyDto(c.Code, c.Name, c.ForCoins)))
            .WithName("GetCurrencies")
            .WithSummary("The currencies there are rates of")
            .WithDescription("The rate of a pair is the data key currency.<code>_<code>.rate, in small letters: currency.eur_pln.rate. Asks nobody.")
            .Produces<IEnumerable<CurrencyDto>>();

        group.MapGet("/rates/coins", GetCoinsAsync)
            .WithName("GetCoins")
            .WithSummary("The biggest cryptocurrencies, the biggest first")
            .WithDescription("The price of a coin is the data key crypto.<id>_<code>.rate: crypto.bitcoin_pln.rate. Asks CoinGecko, once a day.")
            .Produces<IEnumerable<CoinDto>>()
            .Produces<ErrorDto>(StatusCodes.Status502BadGateway);
    }

    private static async Task<IResult> GetCoinsAsync(ICoinSource coins, CancellationToken cancellationToken)
    {
        try
        {
            return Results.Ok((await coins.CoinsAsync(cancellationToken)).Select(c => new CoinDto(c.Id, c.Symbol, c.Name)));
        }
        catch (RatesException ex)
        {
            return Results.Json(new ErrorDto(ex.Message), statusCode: StatusCodes.Status502BadGateway);
        }
    }
}
