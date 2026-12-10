using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;

namespace DeskDash.Server.Usb;

/// <summary>A device as the adb server lists it: "R58M12ABCDE" in state "device", "unauthorized", "offline"...</summary>
public sealed record AdbDevice(string Serial, string State)
{
    /// <summary>Ready for commands: USB debugging is on and the phone allowed this computer.</summary>
    public bool IsReady => State == "device";
}

/// <summary>
/// The adb server's own protocol on 127.0.0.1:5037 (AOSP adb, SERVICES.TXT), the part used here: a request is its
/// length in 4 hex digits and the text ("0012host:track-devices"); the answer starts with "OKAY", or "FAIL" with a
/// length-prefixed message. host:track-devices then sends the device list, length-prefixed, at once and on every
/// change: one "serial\tstate" line per device.
/// </summary>
public static class AdbProtocol
{
    public const string TrackDevices = "host:track-devices";

    /// <summary>The adb server's port: ANDROID_ADB_SERVER_PORT, as adb itself reads it, or 5037.</summary>
    public static int ServerPort() =>
        int.TryParse(Environment.GetEnvironmentVariable("ANDROID_ADB_SERVER_PORT"), out var port) && port is > 0 and <= 65535 ? port : 5037;

    public static byte[] Request(string service) =>
        Encoding.ASCII.GetBytes(service.Length.ToString("x4", CultureInfo.InvariantCulture) + service);

    /// <summary>"serial\tstate" lines; blank lines are skipped.</summary>
    public static IReadOnlyList<AdbDevice> ParseDevices(string payload) =>
        payload.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(line => line.Split('\t', 2))
            .Where(parts => parts.Length == 2 && parts[0].Length > 0)
            .Select(parts => new AdbDevice(parts[0], parts[1].Trim()))
            .ToList();

    /// <summary>
    /// Reads the answer to host:track-devices: the status, then every device list until the server closes the
    /// connection (it was stopped). A refused request throws <see cref="AdbException"/>.
    /// </summary>
    public static async IAsyncEnumerable<IReadOnlyList<AdbDevice>> ReadDeviceListsAsync(
        Stream stream,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        await ReadStatusAsync(stream, cancellationToken);
        while (await ReadFrameAsync(stream, cancellationToken) is { } payload)
        {
            yield return ParseDevices(payload);
        }
    }

    /// <summary>"OKAY" returns; "FAIL" throws with the server's message.</summary>
    public static async Task ReadStatusAsync(Stream stream, CancellationToken cancellationToken)
    {
        var status = await ReadTextAsync(stream, 4, cancellationToken)
            ?? throw new AdbException("The adb server closed the connection without an answer.");
        if (status == "OKAY")
        {
            return;
        }

        if (status == "FAIL")
        {
            var message = await ReadFrameAsync(stream, cancellationToken);
            throw new AdbException($"The adb server refused: {message ?? "no reason given"}");
        }

        throw new AdbException($"The adb server answered '{status}', not OKAY or FAIL.");
    }

    /// <summary>One length-prefixed text, or null when the connection ends before it starts.</summary>
    private static async Task<string?> ReadFrameAsync(Stream stream, CancellationToken cancellationToken)
    {
        var header = await ReadTextAsync(stream, 4, cancellationToken);
        if (header is null)
        {
            return null;
        }

        if (!int.TryParse(header, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var length))
        {
            throw new AdbException($"The adb server sent '{header}' where a length was expected.");
        }

        return length == 0
            ? ""
            : await ReadTextAsync(stream, length, cancellationToken) ?? throw new AdbException("The adb server's answer was cut off.");
    }

    private static async Task<string?> ReadTextAsync(Stream stream, int length, CancellationToken cancellationToken)
    {
        var buffer = new byte[length];
        var read = 0;
        while (read < length)
        {
            var n = await stream.ReadAsync(buffer.AsMemory(read), cancellationToken);
            if (n == 0)
            {
                return read == 0 ? null : throw new AdbException("The adb server's answer was cut off.");
            }

            read += n;
        }

        return Encoding.UTF8.GetString(buffer);
    }
}

/// <summary>adb did not do what was asked; the message says why, for the panel.</summary>
public class AdbException(string message) : Exception(message);

/// <summary>No adb server answers on its port: it is not running (yet).</summary>
public sealed class AdbNotRunningException(string message) : AdbException(message);
