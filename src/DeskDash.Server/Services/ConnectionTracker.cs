namespace DeskDash.Server.Services
{
    public interface IConnectionTracker
    {
        int ConnectionCount { get; }
        void AddConnection();
        void RemoveConnection();
        Task WaitForConnectionAsync(CancellationToken cancellationToken);
    }

    public class ConnectionTracker : IConnectionTracker
    {
        private int _connectionCount;
        private readonly SemaphoreSlim _signal = new(0);
        private readonly object _lock = new();

        public int ConnectionCount => _connectionCount;

        public void AddConnection()
        {
            lock (_lock)
            {
                _connectionCount++;
                if (_connectionCount == 1)
                {
                    _signal.Release();
                }
            }
        }

        public void RemoveConnection()
        {
            lock (_lock)
            {
                _connectionCount = Math.Max(0, _connectionCount - 1);
            }
        }

        public async Task WaitForConnectionAsync(CancellationToken cancellationToken)
        {
            while (_connectionCount == 0 && !cancellationToken.IsCancellationRequested)
            {
                await _signal.WaitAsync(cancellationToken);
            }
        }
    }
}
