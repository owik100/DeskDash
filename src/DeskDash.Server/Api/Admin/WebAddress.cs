namespace DeskDash.Server.Api.Admin;

/// <summary>An address the user typed or pasted in the panel.</summary>
internal static class WebAddress
{
    private const int MaxLength = 2000;

    /// <summary>
    /// As a web address: "example.com" gets its https, and so do the links some pages have for programs (feed:, webcal:).
    /// Null for anything else.
    /// </summary>
    public static Uri? Parse(string? text)
    {
        var url = text?.Trim() ?? "";
        if (url.StartsWith("feed:", StringComparison.OrdinalIgnoreCase))
        {
            url = url["feed:".Length..].TrimStart('/');
        }
        else if (url.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("webcals://", StringComparison.OrdinalIgnoreCase))
        {
            url = url[(url.IndexOf("://", StringComparison.Ordinal) + 3)..];
        }

        if (url.Length is 0 or > MaxLength || url.Any(char.IsWhiteSpace))
        {
            return null;
        }

        return Uri.TryCreate(url.Contains("://") ? url : $"https://{url}", UriKind.Absolute, out var address) &&
            (address.Scheme == Uri.UriSchemeHttp || address.Scheme == Uri.UriSchemeHttps) && (address.Host.Contains('.') || address.IsLoopback)
                ? address
                : null;
    }
}
