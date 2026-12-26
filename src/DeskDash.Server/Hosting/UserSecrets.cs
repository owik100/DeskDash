using System.Security.Cryptography;
using System.Text;
using DeskDash.Core.Platform;

namespace DeskDash.Server.Hosting;

/// <summary>Encrypts with Windows' data protection (DPAPI), as the certificate (<see cref="ServerCertificate"/>): only this Windows user on this PC reads it back.</summary>
public sealed class UserSecrets : ISecretProtector
{
    private static readonly byte[] Entropy = "DeskDash saved address"u8.ToArray();

    public string Protect(string secret) =>
        Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(secret), Entropy, DataProtectionScope.CurrentUser));

    public string? Unprotect(string encrypted)
    {
        try
        {
            return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(encrypted), Entropy, DataProtectionScope.CurrentUser));
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            return null;
        }
    }
}
