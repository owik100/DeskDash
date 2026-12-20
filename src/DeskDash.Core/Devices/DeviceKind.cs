namespace DeskDash.Core.Devices;

/// <summary>
/// What kind of client a paired device is. The app is the default (also for devices.json written before kinds);
/// a browser session is paired with a browser code and its token travels in an HttpOnly cookie. New client types
/// (e.g. ESP32, desktop) add a value here instead of another flag.
/// </summary>
public enum DeviceKind
{
    /// <summary>A native client app: its token is kept by the app and sent as a Bearer token.</summary>
    App,

    /// <summary>A browser session: its token is in the <c>__Host-deskdash</c> cookie.</summary>
    Browser,
}
