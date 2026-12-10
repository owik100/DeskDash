using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace DeskDash.Server.Api.Admin;

/// <summary>
/// The admin key: a secret only the user's browser on this computer has, so that the admin panel and its API are
/// not open to everything that reaches the server from a loopback address. Needed only while phones on USB are set
/// up (<see cref="RequiredSetting"/>): adb reverse brings any app on the phone in as this computer. Otherwise the
/// address, host name and header are enough, and the panel's browser gets the cookie quietly, so turning USB on does
/// not lock it out. A tunnel set up by hand (adb reverse, ngrok) without the setting is not covered.
/// <list type="bullet">
/// <item>Made once and kept in admin.key in the data folder; a new one: delete the file and restart the server.</item>
/// <item>The server prints the link with the key at start (http://localhost:5267/admin/?key=...). Opening it once
/// gives the browser the <see cref="CookieName"/> cookie, so the panel opens as usual afterwards.</item>
/// <item>The cookie is HttpOnly (pages' scripts can't read it) and SameSite=Strict (other sites' pages can't send
/// it).</item>
/// </list>
/// </summary>
public sealed class AdminKey
{
    public const string CookieName = "deskdash-admin";

    /// <summary>The query parameter of the link with the key.</summary>
    public const string QueryName = "key";

    /// <summary>Shorter keys in the file are replaced: 32 random bytes in base64url have 43 characters.</summary>
    public const int MinLength = 32;

    /// <summary>The browser keeps the cookie this long; browsers cap it at 400 days.</summary>
    public static readonly TimeSpan CookieLifetime = TimeSpan.FromDays(400);

    /// <summary>The setting that turns the key on: phones on USB set up by the server, "Usb": { "AutoForward": true }.</summary>
    public const string RequiredSetting = "Usb:AutoForward";

    private readonly byte[] _bytes;
    private readonly Func<bool> _required;

    /// <param name="required">Read on every request, so a change to settings.json applies at once.</param>
    public AdminKey(string file, Func<bool> required, ILogger<AdminKey> logger)
    {
        Path = file;
        Value = LoadOrCreate(file, logger);
        _bytes = Encoding.UTF8.GetBytes(Value);
        _required = required;
    }

    /// <summary>Whether the admin panel and its API need the key now.</summary>
    public bool Required => _required();

    /// <summary>True when <see cref="RequiredSetting"/> is "true"; anything else, or nothing, is false.</summary>
    public static bool RequiredBy(IConfiguration configuration) =>
        bool.TryParse(configuration[RequiredSetting], out var on) && on;

    /// <summary>The key itself; for the link printed at start and for tests.</summary>
    public string Value { get; }

    /// <summary>The file the key is kept in.</summary>
    public string Path { get; }

    /// <summary>Whether <paramref name="candidate"/> is the key, compared in constant time.</summary>
    public bool Matches(string? candidate) =>
        !string.IsNullOrEmpty(candidate) && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(candidate), _bytes);

    /// <summary>Whether the request carries the key in its cookie.</summary>
    public bool IsIn(HttpRequest request) => Matches(request.Cookies[CookieName]);

    /// <summary>Gives the browser the cookie with the key.</summary>
    public void SetCookie(HttpResponse response) =>
        response.Cookies.Append(CookieName, Value, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = response.HttpContext.Request.IsHttps,
            Path = "/",
            MaxAge = CookieLifetime,
            IsEssential = true,
        });

    private static string LoadOrCreate(string file, ILogger logger)
    {
        try
        {
            if (File.Exists(file))
            {
                var saved = File.ReadAllText(file).Trim();
                if (saved.Length >= MinLength && !saved.Any(char.IsWhiteSpace))
                {
                    return saved;
                }

                logger.LogWarning("{Path} holds no usable key (at least {Length} characters, no spaces): making a new one", file, MinLength);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Not overwritten: the file may be fine and only locked for a moment.
            logger.LogError("Can't read the admin key from {Path} ({Error}); a key for this run only is used", file, ex.Message);
            return NewKey();
        }

        var key = NewKey();
        try
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(file)!);
            var temporary = file + ".tmp";
            File.WriteAllText(temporary, key + Environment.NewLine);
            File.Move(temporary, file, overwrite: true);
            logger.LogInformation("Made a new admin key in {Path}", file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            logger.LogError("Can't save the admin key to {Path} ({Error}); a key for this run only is used", file, ex.Message);
        }

        return key;
    }

    private static string NewKey() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
}
