using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace DeskDash.Server.Hosting;

/// <summary>
/// The certificate the server's HTTPS port shows. Made by the server itself on its first start (no domain, no
/// certificate authority) and kept in the data folder; a phone trusts it because pairing gave it the certificate's
/// <see cref="Fingerprint"/> (pinning), not because anyone signed it.
/// <list type="bullet">
/// <item>ECDSA P-256, valid for <see cref="Validity"/>: the phone compares fingerprints only, so the dates and the
/// name do not matter to it, and a certificate that never runs out never voids the pairings.</item>
/// <item>The file holds the certificate with its private key as PKCS#12, encrypted with DPAPI for this Windows user:
/// a copy of the data folder (a backup, another account) does not give the key. Linux (phase 9) needs its own way.</item>
/// <item>A file that can't be read (damaged, another Windows user's) is replaced by a new certificate, as on the
/// first start: the server keeps working, and paired phones have to pair again.</item>
/// <item><see cref="Renew"/> makes a new one on request (Settings), which also voids every pairing.</item>
/// </list>
/// </summary>
public sealed class ServerCertificate : IDisposable
{
    public static readonly TimeSpan Validity = TimeSpan.FromDays(20 * 365);

    /// <summary>Hex characters of the fingerprint in <see cref="CheckCode"/>: 48 bits, which no one can match by trying.</summary>
    public const int CheckCodeLength = 12;

    /// <summary>Mixed into DPAPI, so a blob from another program that uses DPAPI for this user is not taken for ours.</summary>
    private static readonly byte[] Entropy = "DeskDash server certificate"u8.ToArray();

    private readonly string _file;
    private readonly string _name;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly Lock _gate = new();
    private X509Certificate2 _current;

    /// <param name="file">Where it is kept (<see cref="AppPaths.CertificateFile"/>).</param>
    /// <param name="name">The computer's name, for the certificate's subject ("DeskDash on MY-PC").</param>
    public ServerCertificate(string file, string name, TimeProvider time, ILogger<ServerCertificate> logger)
    {
        _file = file;
        _name = name;
        _time = time;
        _logger = logger;
        _current = LoadOrCreate();
        Fingerprint = FingerprintOf(_current);
    }

    /// <summary>The certificate in use, with its private key. Read on every new HTTPS connection.</summary>
    public X509Certificate2 Current
    {
        get
        {
            lock (_gate)
            {
                return _current;
            }
        }
    }

    /// <summary>SHA-256 of the certificate (DER), 64 lowercase hex characters: what a paired phone pins.</summary>
    public string Fingerprint { get; private set; }

    /// <summary>The fingerprint's first characters for people to read: "AB12 CD34 EF56".</summary>
    public string CheckCode => CheckCodeOf(Fingerprint);

    /// <summary>Raised after <see cref="Renew"/>, with the new fingerprint.</summary>
    public event Action<string>? Renewed;

    /// <summary>
    /// A new certificate in place of this one, saved and used for new connections at once. Every paired phone pinned
    /// the old one, so the caller unpairs them. The old certificate stays usable for connections already open.
    /// </summary>
    public string Renew()
    {
        string fingerprint;
        lock (_gate)
        {
            _current = Create();
            Fingerprint = fingerprint = FingerprintOf(_current);
        }

        _logger.LogWarning("Made a new HTTPS certificate, {CheckCode}; paired devices have to pair again", CheckCode);
        Renewed?.Invoke(fingerprint);
        return fingerprint;
    }

    public static string FingerprintOf(X509Certificate2 certificate) =>
        Convert.ToHexStringLower(SHA256.HashData(certificate.RawData));

    /// <summary>"AB12 CD34 EF56" from a fingerprint; shorter text is grouped as far as it goes.</summary>
    public static string CheckCodeOf(string fingerprint)
    {
        var start = fingerprint[..Math.Min(CheckCodeLength, fingerprint.Length)].ToUpperInvariant();
        return string.Join(' ', start.Chunk(4).Select(c => new string(c)));
    }

    private X509Certificate2 LoadOrCreate()
    {
        if (File.Exists(_file))
        {
            try
            {
                var certificate = Import(ProtectedData.Unprotect(File.ReadAllBytes(_file), Entropy, DataProtectionScope.CurrentUser));
                if (certificate.HasPrivateKey)
                {
                    _logger.LogInformation("HTTPS certificate {CheckCode} from {Path}", CheckCodeOf(FingerprintOf(certificate)), _file);
                    return certificate;
                }

                certificate.Dispose();
                _logger.LogError("{Path} holds a certificate without its key; making a new one. Paired devices have to pair again", _file);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or CryptographicException)
            {
                _logger.LogError("Can't read the HTTPS certificate in {Path} ({Error}); making a new one. Paired devices have to pair again", _file, ex.Message);
            }
        }

        var created = Create();
        _logger.LogInformation("Made the HTTPS certificate {CheckCode} in {Path}", CheckCodeOf(FingerprintOf(created)), _file);
        return created;
    }

    /// <summary>Makes a certificate and saves it; when it can't be saved, it is used for this run only (logged).</summary>
    private X509Certificate2 Create()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var request = new CertificateRequest($"CN=DeskDash on {Sanitize(_name)}", key, HashAlgorithmName.SHA256);
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
        request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
        var now = _time.GetUtcNow();
        using var made = request.CreateSelfSigned(now.AddDays(-1), now + Validity);
        var pkcs12 = made.Export(X509ContentType.Pkcs12);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            var temporary = _file + ".tmp";
            File.WriteAllBytes(temporary, ProtectedData.Protect(pkcs12, Entropy, DataProtectionScope.CurrentUser));
            File.Move(temporary, _file, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or CryptographicException)
        {
            _logger.LogError("Can't save the HTTPS certificate to {Path} ({Error}); it is used for this run only, so paired devices have to pair again after a restart", _file, ex.Message);
        }

        return Import(pkcs12);
    }

    /// <summary>
    /// Loaded with its key in a key container, not an ephemeral one: Windows' TLS (SChannel) can't use ephemeral keys.
    /// The container goes when the certificate is disposed.
    /// </summary>
    private static X509Certificate2 Import(byte[] pkcs12) =>
        X509CertificateLoader.LoadPkcs12(pkcs12, password: null, X509KeyStorageFlags.UserKeySet);

    /// <summary>The computer's name as it can stand in a certificate's subject: no commas, quotes or other markup.</summary>
    private static string Sanitize(string name)
    {
        var clean = new string(name.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_' or '.' or ' ').ToArray()).Trim();
        return clean.Length > 0 ? clean : "this computer";
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _current.Dispose();
        }
    }
}
