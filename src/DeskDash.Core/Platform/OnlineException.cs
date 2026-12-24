namespace DeskDash.Core.Platform;

/// <summary>A service on the internet gave no usable answer; the message says why, for the log and the panel.</summary>
public class OnlineException(string message, Exception? inner = null) : Exception(message, inner);
