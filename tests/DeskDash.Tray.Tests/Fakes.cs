using DeskDash.Core.Runtime;

namespace DeskDash.Tray.Tests
{
    public sealed class FakeChild(int id) : IServerProcess
    {
        public int Id { get; } = id;

        public bool HasExited { get; set; }

        public int ExitCode { get; set; }

        public bool Killed { get; private set; }

        public bool Disposed { get; private set; }

        public Task<bool> WaitForExitAsync(TimeSpan timeout) => Task.FromResult(HasExited);

        public void Kill()
        {
            Killed = true;
            HasExited = true;
            ExitCode = -1;
        }

        public void Dispose() => Disposed = true;
    }

    public sealed class FakeProcesses : IServerProcesses
    {
        private int _nextId = 1000;

        public List<(string Exe, IReadOnlyList<string> Args, string WorkingDirectory)> Started { get; } = [];

        public List<FakeChild> Children { get; } = [];

        /// <summary>The processes that run, by id.</summary>
        public HashSet<int> Alive { get; } = [];

        public Exception? StartFails { get; set; }

        public IServerProcess Start(string exe, IReadOnlyList<string> args, string workingDirectory)
        {
            if (StartFails is not null)
            {
                throw StartFails;
            }

            Started.Add((exe, args, workingDirectory));
            var child = new FakeChild(_nextId++);
            Children.Add(child);
            Alive.Add(child.Id);
            return child;
        }

        public bool IsAlive(RunningServer server) => Alive.Contains(server.ProcessId);
    }

    public sealed class FakeApi : IServerApi
    {
        public ServerStatus? Status { get; set; } = new("1.0.0", 1);

        public bool StopAccepted { get; set; } = true;

        public List<int> StopRequests { get; } = [];

        /// <summary>What the server does when asked to stop.</summary>
        public Action? OnStop { get; set; }

        public Task<ServerStatus?> GetStatusAsync(int port, CancellationToken cancellationToken = default) => Task.FromResult(Status);

        public Task<bool> StopAsync(int port, CancellationToken cancellationToken = default)
        {
            StopRequests.Add(port);
            if (StopAccepted)
            {
                OnStop?.Invoke();
            }

            return Task.FromResult(StopAccepted);
        }
    }

    public sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    public sealed class FakeRunKey : IRunKey
    {
        public Dictionary<string, string> Values { get; } = [];

        public string? Get(string name) => Values.GetValueOrDefault(name);

        public void Set(string name, string value) => Values[name] = value;

        public void Delete(string name) => Values.Remove(name);
    }

    /// <summary>A folder under the temp folder, deleted at the end.</summary>
    public sealed class TempFolder : IDisposable
    {
        public string Path { get; } = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        public TempFolder() => Directory.CreateDirectory(Path);

        public string File(string name, string text = "")
        {
            var file = System.IO.Path.Combine(Path, name);
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(file)!);
            System.IO.File.WriteAllText(file, text);
            return file;
        }

        public void Dispose() => Directory.Delete(Path, recursive: true);
    }
}
