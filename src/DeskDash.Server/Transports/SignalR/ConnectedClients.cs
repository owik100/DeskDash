using System.Collections.Concurrent;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>Paired devices connected to /hubs/desk, for the admin status and to close the connections of an unpaired one.</summary>
public sealed class ConnectedClients
{
    private readonly ConcurrentDictionary<string, (ConnectedClient Client, Action Abort)> _clients = new();

    /// <param name="abort">Closes the connection.</param>
    public void Add(string connectionId, ConnectedClient client, Action abort) => _clients[connectionId] = (client, abort);

    public void Remove(string connectionId) => _clients.TryRemove(connectionId, out _);

    /// <summary>Oldest connection first.</summary>
    public IReadOnlyList<ConnectedClient> All() => _clients.Values.Select(c => c.Client).OrderBy(c => c.ConnectedAt).ToList();

    /// <summary>The ids of the device's open connections.</summary>
    public IReadOnlyList<string> ConnectionsOf(string deviceId) =>
        _clients.Where(c => c.Value.Client.DeviceId == deviceId).Select(c => c.Key).ToList();

    /// <summary>The device was renamed in the admin panel: its open connections show the new name at once.</summary>
    public void Rename(string deviceId, string name)
    {
        foreach (var (connectionId, entry) in _clients)
        {
            if (entry.Client.DeviceId == deviceId)
            {
                _clients.TryUpdate(connectionId, (entry.Client with { Device = name }, entry.Abort), entry);
            }
        }
    }

    /// <summary>Closes every connection of the device; returns how many there were.</summary>
    public int Disconnect(string deviceId)
    {
        var count = 0;
        foreach (var (connectionId, entry) in _clients)
        {
            if (entry.Client.DeviceId == deviceId && _clients.TryRemove(connectionId, out _))
            {
                entry.Abort();
                count++;
            }
        }

        return count;
    }
}

/// <param name="DeviceId">The paired device's id in devices.json.</param>
/// <param name="Device">Its name, e.g. "Pixel 7".</param>
/// <param name="Address">The client's IP address, when known.</param>
/// <param name="App">The app's version from Hello, when it gave one.</param>
/// <param name="Protocol">The protocol version the connection uses.</param>
public sealed record ConnectedClient(
    string DeviceId, string Device, string? Address, DateTimeOffset ConnectedAt, string? App = null, int Protocol = DeskProtocol.Version);
