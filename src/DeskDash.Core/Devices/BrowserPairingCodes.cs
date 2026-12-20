using System.Security.Cryptography;
using System.Text;

namespace DeskDash.Core.Devices;

/// <summary>
/// The one-time code a browser exchanges for a session cookie. A separate pool from the phone's
/// <see cref="PairingCodes"/>: one code at a time, valid <see cref="Lifetime"/>, used once, shown as "ABCD-EFGH"
/// (8 characters, no 0/O, 1/I or L). Wrong tries share <see cref="MaxWrongTries"/>; the last one ends the code.
/// Kept in memory only: a restart forgets it.
/// </summary>
public sealed class BrowserPairingCodes
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    public const int MaxWrongTries = 10;

    public const int CodeLength = 8;

    public const string Alphabet = PairingCodes.ManualAlphabet;

    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private BrowserPairingCode? _current;
    private int _wrongTries;

    public BrowserPairingCodes(TimeProvider time)
    {
        _time = time;
    }

    /// <summary>The code in use, or null when there is none or it expired.</summary>
    public BrowserPairingCode? Current
    {
        get
        {
            lock (_gate)
            {
                return Active();
            }
        }
    }

    /// <summary>A new browser session code, replacing the previous one.</summary>
    public BrowserPairingCode Create()
    {
        lock (_gate)
        {
            _current = new BrowserPairingCode(NewCode(), _time.GetUtcNow() + Lifetime);
            _wrongTries = 0;
            return _current;
        }
    }

    /// <summary>Forgets the code: the panel closed its browser pairing window.</summary>
    public void Cancel()
    {
        lock (_gate)
        {
            _current = null;
        }
    }

    /// <summary>Uses up the code when <paramref name="code"/> is it (case, spaces and hyphens are ignored); says why not otherwise.</summary>
    public RedeemResult Redeem(string? code)
    {
        lock (_gate)
        {
            if (Active() is not { } current)
            {
                return RedeemResult.NoCode;
            }

            var given = Normalize(code);
            if (given.Length == current.Code.Length && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(current.Code)))
            {
                _current = null;
                return RedeemResult.Ok;
            }

            if (++_wrongTries >= MaxWrongTries)
            {
                _current = null;
                return RedeemResult.TooManyTries;
            }

            return RedeemResult.WrongCode;
        }
    }

    /// <summary>The code as shown to people: "ABCD-EFGH".</summary>
    public static string Format(string code) => code.Length == CodeLength ? $"{code[..4]}-{code[4..]}" : code;

    private BrowserPairingCode? Active()
    {
        if (_current is not null && _time.GetUtcNow() >= _current.ExpiresAt)
        {
            _current = null;
        }

        return _current;
    }

    private static string NewCode()
    {
        var chars = new char[CodeLength];
        for (var i = 0; i < chars.Length; i++)
        {
            chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        }

        return new string(chars);
    }

    private static string Normalize(string? code)
    {
        var text = (code ?? "").Trim().ToUpperInvariant();
        return string.Concat(text.Where(c => !char.IsWhiteSpace(c) && c != '-'));
    }
}

/// <summary>The short code a browser pairs with: 8 characters, no hyphen (shown with <see cref="BrowserPairingCodes.Format"/>).</summary>
public sealed record BrowserPairingCode(string Code, DateTimeOffset ExpiresAt);
