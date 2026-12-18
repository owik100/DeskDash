using System.Security.Cryptography;
using System.Text;

namespace DeskDash.Core.Devices;

/// <summary>
/// The one-time codes a device exchanges for its token. The admin panel asks for a session and shows a QR code with
/// the long code and, for typing by hand, the 12-character manual code; one session at a time, valid for
/// <see cref="Lifetime"/>, used once. A new session replaces the old one. Wrong codes and manual-pairing proof queries
/// share <see cref="MaxWrongTries" /> tries; the last one ends the session, so nobody in the network can guess it or
/// query it in a loop. The panel then asks for a new one. Kept in memory only: a restart forgets the session.
/// </summary>
public sealed class PairingCodes
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    /// <summary>
    /// Wrong codes and proof queries share this limit; the last one ends the session. Not for guessing (the codes are
    /// far too long for that) but so a session can't be queried in a loop; room for a few typos when typed by hand,
    /// each of which costs a proof query.
    /// </summary>
    public const int MaxWrongTries = 10;

    /// <summary>Characters of the long code: base32 of 16 random bytes (128 bits).</summary>
    public const int LongCodeLength = 26;

    public const int LongCodeBytes = 16;

    /// <summary>Characters of the manual code: 12 characters, 5 bits each.</summary>
    public const int ManualCodeLength = 12;

    public const int NonceBytes = 16;

    public const int NonceHexLength = NonceBytes * 2;

    /// <summary>Characters of the manual code: no 0/O, 1/I or L, which look alike when read off the screen.</summary>
    public const string ManualAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    private readonly TimeProvider _time;
    private readonly Lock _gate = new();
    private PairingCode? _current;
    private int _wrongTries;

    public PairingCodes(TimeProvider time)
    {
        _time = time;
    }

    /// <summary>The code in use, or null when there is none or it expired.</summary>
    public PairingCode? Current
    {
        get
        {
            lock (_gate)
            {
                return Active();
            }
        }
    }

    /// <summary>A new session: the long code for the QR code and the manual code to type.</summary>
    public PairingCode Create()
    {
        lock (_gate)
        {
            _current = new PairingCode(LongCode(), ManualCode(), _time.GetUtcNow() + Lifetime);
            _wrongTries = 0;
            return _current;
        }
    }

    /// <summary>Forgets the session: the panel closed its pairing window.</summary>
    public void Cancel()
    {
        lock (_gate)
        {
            _current = null;
        }
    }

    /// <summary>Uses up the session when <paramref name="code"/> is either code in it; says why not otherwise.</summary>
    public RedeemResult Redeem(string? code)
    {
        lock (_gate)
        {
            if (Active() is not { } current)
            {
                return RedeemResult.NoCode;
            }

            var given = Normalize(code);
            if (Same(given, current.LongCode) || Same(given, current.ManualCode))
            {
                _current = null;
                return RedeemResult.Ok;
            }

            return TryUse() ? RedeemResult.WrongCode : RedeemResult.TooManyTries;
        }
    }

    /// <summary>
    /// The server's proof for manual pairing: HMAC-SHA256 with the manual code as key over the nonce and the
    /// certificate's fingerprint (<see cref="ProofOf"/>). Counts as one try; the result says why there is no proof.
    /// </summary>
    public (RedeemResult Result, string? Proof) Proof(string nonceHex, string fingerprint)
    {
        lock (_gate)
        {
            if (Active() is not { } current)
            {
                return (RedeemResult.NoCode, null);
            }

            if (!TryUse())
            {
                return (RedeemResult.TooManyTries, null);
            }

            return (RedeemResult.Ok, ProofOf(current.ManualCode, nonceHex, fingerprint));
        }
    }

    /// <summary>
    /// HMAC-SHA256 with the 12-character manual code as key over the nonce and the certificate's SHA-256 fingerprint,
    /// both as lowercase hex text; 64 lowercase hex characters. The app computes the same with the certificate it
    /// sees, and only when they match sends the code.
    /// </summary>
    public static string ProofOf(string manualCode, string nonceHex, string fingerprint)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(manualCode));
        return Convert.ToHexStringLower(hmac.ComputeHash(Encoding.UTF8.GetBytes(nonceHex + fingerprint)));
    }

    /// <summary>Counts one try: false when it was the last allowed one and the session is over.</summary>
    private bool TryUse()
    {
        if (++_wrongTries >= MaxWrongTries)
        {
            _current = null;
            return false;
        }

        return true;
    }

    private PairingCode? Active()
    {
        if (_current is not null && _time.GetUtcNow() >= _current.ExpiresAt)
        {
            _current = null;
        }

        return _current;
    }

    private static string LongCode()
    {
        var bytes = RandomNumberGenerator.GetBytes(LongCodeBytes);
        var chars = new char[LongCodeLength];
        var buffer = 0;
        var bits = 0;
        var index = 0;
        foreach (var b in bytes)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                chars[index++] = Base32Alphabet[(buffer >> (bits - 5)) & 31];
                bits -= 5;
            }
        }

        if (bits > 0)
        {
            chars[index++] = Base32Alphabet[(buffer << (5 - bits)) & 31];
        }

        return new string(chars);
    }

    private static string ManualCode()
    {
        var chars = new char[ManualCodeLength];
        for (var i = 0; i < chars.Length; i++)
        {
            chars[i] = ManualAlphabet[RandomNumberGenerator.GetInt32(ManualAlphabet.Length)];
        }

        return new string(chars);
    }

    /// <summary>What the user typed: no spaces or hyphens, capitals only.</summary>
    private static string Normalize(string? code)
    {
        var text = (code ?? "").Trim().ToUpperInvariant();
        return string.Concat(text.Where(c => !char.IsWhiteSpace(c) && c != '-'));
    }

    private static bool Same(string given, string code) =>
        given.Length == code.Length && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(code));
}

/// <summary>The codes of one pairing session: the long one in the QR link and the 12-character manual one.</summary>
public sealed record PairingCode(string LongCode, string ManualCode, DateTimeOffset ExpiresAt);

public enum RedeemResult
{
    Ok,

    /// <summary>No code was asked for, or it expired, was used or was given up after too many tries.</summary>
    NoCode,

    WrongCode,

    /// <summary>This try was the last one allowed: the session no longer works.</summary>
    TooManyTries,
}
