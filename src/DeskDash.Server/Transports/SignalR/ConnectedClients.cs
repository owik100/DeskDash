using System.Collections.Concurrent;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>Clients connected to /hubs/desk that said Hello, for the admin status.</summary>
public sealed class ConnectedClients
{
    private readonly ConcurrentDictionary<string, ConnectedClient> _clients = new();

    public void Add(string connectionId, ConnectedClient client) => _clients[connectionId] = client;

    public void Remove(string connectionId) => _clients.TryRemove(connectionId, out _);

    /// <summary>Oldest connection first.</summary>
    public IReadOnlyList<ConnectedClient> All() => _clients.Values.OrderBy(c => c.ConnectedAt).ToList();
}

/// <param name="Device">The name from Hello, e.g. "Pixel 7".</param>
/// <param name="Address">The client's IP address, when known.</param>
public sealed record ConnectedClient(string Device, string? Address, DateTimeOffset ConnectedAt);
