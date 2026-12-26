namespace DeskDash.Core.Platform;

/// <summary>Encrypts what the server keeps on disk but nobody else should read, for the user it runs as, on this computer.</summary>
public interface ISecretProtector
{
    string Protect(string secret);

    /// <summary>The secret again; null when it was encrypted by another user or on another computer, or is damaged.</summary>
    string? Unprotect(string encrypted);
}
