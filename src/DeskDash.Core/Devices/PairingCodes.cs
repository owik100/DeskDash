using System.Security.Cryptography;
using System.Text;

namespace DeskDash.Core.Devices;

/// <summary>
/// The one-time code a device exchanges for its token. The admin panel asks for a code and shows it (as a QR code
/// and as text); one code at a time, valid for <see cref="Lifetime"/>, used once. A new code replaces the old one.
/// After <see cref="MaxWrongTries"/> wrong codes the code stops working, so nobody in the network can guess it;
/// the panel then asks for a new one. Kept in memory only: a restart forgets the code.
/// </summary>
public sealed class PairingCodes
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    public const int MaxWrongTries = 5;

    public const int Digits = 6;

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

    /// <summary>A new code: six digits, easy to type when the camera can't read the QR code.</summary>
    public PairingCode Create()
    {
        lock (_gate)
        {
            var code = RandomNumberGenerator.GetInt32(0, (int)Math.Pow(10, Digits)).ToString($"D{Digits}");
            _current = new PairingCode(code, _time.GetUtcNow() + Lifetime);
            _wrongTries = 0;
            return _current;
        }
    }

    /// <summary>Forgets the code: the panel closed its pairing window.</summary>
    public void Cancel()
    {
        lock (_gate)
        {
            _current = null;
        }
    }

    /// <summary>Uses up the code when <paramref name="code"/> is the one in use; says why not otherwise.</summary>
    public RedeemResult Redeem(string? code)
    {
        lock (_gate)
        {
            if (Active() is not { } current)
            {
                return RedeemResult.NoCode;
            }

            var given = Encoding.UTF8.GetBytes((code ?? "").Trim());
            if (CryptographicOperations.FixedTimeEquals(given, Encoding.UTF8.GetBytes(current.Code)))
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

    private PairingCode? Active()
    {
        if (_current is not null && _time.GetUtcNow() >= _current.ExpiresAt)
        {
            _current = null;
        }

        return _current;
    }
}

public sealed record PairingCode(string Code, DateTimeOffset ExpiresAt);

public enum RedeemResult
{
    Ok,

    /// <summary>No code was asked for, or it expired, was used or was given up after wrong tries.</summary>
    NoCode,

    WrongCode,

    /// <summary>This wrong code was the last one allowed: the code no longer works.</summary>
    TooManyTries,
}
