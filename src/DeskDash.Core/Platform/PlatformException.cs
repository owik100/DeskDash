namespace DeskDash.Core.Platform;

/// <summary>
/// An expected platform failure with a message that can be shown to the user,
/// e.g. "No default audio output device".
/// </summary>
public class PlatformException : Exception
{
    public PlatformException(string message) : base(message) { }

    public PlatformException(string message, Exception innerException) : base(message, innerException) { }
}
