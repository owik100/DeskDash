using System.Text.Json;

namespace DeskDash.Tray;

/// <param name="Devices">Devices connected now (phones, the panel's preview).</param>
public sealed record ServerStatus(string Version, int Devices);

/// <summary>The server's admin API on this computer; replaced in tests.</summary>
public interface IServerApi
{
    /// <summary>GET /api/admin/status; null when the server does not answer.</summary>
    Task<ServerStatus?> GetStatusAsync(int port, CancellationToken cancellationToken = default);

    /// <summary>POST /api/admin/server/stop; false when the server did not take it.</summary>
    Task<bool> StopAsync(int port, CancellationToken cancellationToken = default);
}

/// <summary>
/// Calls the admin API as the admin panel does: from this computer, with the X-DeskDash-Admin header and the admin key
/// from admin.key in the cookie (needed while phones on USB are set up).
/// </summary>
public sealed class ServerApi(HttpClient http, string adminKeyFile) : IServerApi
{
    public const string HeaderName = "X-DeskDash-Admin";
    public const string CookieName = "deskdash-admin";

    public async Task<ServerStatus?> GetStatusAsync(int port, CancellationToken cancellationToken = default)
    {
        try
        {
            using var response = await http.SendAsync(Request(HttpMethod.Get, port, "/api/admin/status"), cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var root = json.RootElement;
            var version = root.TryGetProperty("version", out var v) ? v.GetString() ?? "" : "";
            var devices = root.TryGetProperty("devices", out var d) && d.ValueKind == JsonValueKind.Array ? d.GetArrayLength() : 0;
            return new ServerStatus(version, devices);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            return null;
        }
    }

    public async Task<bool> StopAsync(int port, CancellationToken cancellationToken = default)
    {
        try
        {
            using var response = await http.SendAsync(Request(HttpMethod.Post, port, "/api/admin/server/stop"), cancellationToken);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return false;
        }
    }

    /// <summary>The panel's link: with the key, so a browser without the cookie gets it.</summary>
    public string PanelUrl(int port) =>
        AdminKey() is { } key ? $"http://localhost:{port}/admin/?key={Uri.EscapeDataString(key)}" : $"http://localhost:{port}/admin/";

    private HttpRequestMessage Request(HttpMethod method, int port, string path)
    {
        var request = new HttpRequestMessage(method, $"http://127.0.0.1:{port}{path}");
        request.Headers.Add(HeaderName, "1");
        if (AdminKey() is { } key)
        {
            request.Headers.Add("Cookie", $"{CookieName}={key}");
        }

        return request;
    }

    /// <summary>Read every time: the server makes the file on its first start.</summary>
    private string? AdminKey()
    {
        try
        {
            var key = File.ReadAllText(adminKeyFile).Trim();
            return key.Length > 0 ? key : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}
