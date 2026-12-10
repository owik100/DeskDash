using System.Text.Json;

namespace DeskDash.Server.Api;

/// <summary>Reading a request body whatever its Content-Type says (ESP32, curl -d), with a size limit.</summary>
public static class RequestBody
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    /// <summary>The whole body, or null when it is larger than <paramref name="maxBytes"/>.</summary>
    public static async Task<byte[]?> ReadAsync(HttpRequest request, int maxBytes, CancellationToken cancellationToken)
    {
        if (request.ContentLength > maxBytes)
        {
            return null;
        }

        using var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int read;
        while ((read = await request.Body.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > maxBytes)
            {
                return null;
            }

            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }

    /// <summary>
    /// The body as a JSON object of type <typeparamref name="T"/> (property names in any case), or the response
    /// that refuses it: 413 when too large, 400 when it is not a JSON object.
    /// </summary>
    public static async Task<(T? Body, IResult? Refusal)> ReadJsonAsync<T>(HttpRequest request, int maxBytes, string shape, CancellationToken cancellationToken)
        where T : class
    {
        var bytes = await ReadAsync(request, maxBytes, cancellationToken);
        if (bytes is null)
        {
            return (null, TooLarge(maxBytes));
        }

        try
        {
            if (bytes.Length > 0 && JsonSerializer.Deserialize<T>(bytes, JsonOptions) is { } body)
            {
                return (body, null);
            }
        }
        catch (JsonException)
        {
            // Answered below, with the shape to send.
        }

        return (null, Results.BadRequest(new ErrorDto($"Send a JSON object {shape}.")));
    }

    public static IResult TooLarge(long maxBytes) =>
        Results.Json(new ErrorDto($"The body is larger than {maxBytes} bytes."), statusCode: StatusCodes.Status413PayloadTooLarge);
}
