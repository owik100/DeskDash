using System.Runtime.CompilerServices;
using System.Threading.Channels;
using DeskDash.Server.Usb;

namespace DeskDash.Server.Tests.Usb
{
    /// <summary>
    /// adb for the tests: never starts a program. Not found until <see cref="Found"/> is set; device lists come from
    /// <see cref="Send"/> (the real adb server sends the first list at once); <see cref="StopServer"/> ends the
    /// watch as "adb kill-server" would.
    /// </summary>
    public sealed class FakeAdb : IAdb
    {
        private readonly Lock _gate = new();
        private readonly List<string> _calls = [];
        private readonly Channel<IReadOnlyList<AdbDevice>> _lists = Channel.CreateUnbounded<IReadOnlyList<AdbDevice>>();

        /// <summary>The path Locate returns; null: adb is not installed.</summary>
        public string? Found { get; set; }

        /// <summary>Whether the adb server runs; StartServerAsync turns it on.</summary>
        public bool Running { get; set; } = true;

        /// <summary>When set, adb reverse for this serial fails with this message.</summary>
        public string? FailReverseFor { get; set; }

        /// <summary>What was asked, in order: "start-server", "reverse R1 5267", "remove R1 5267".</summary>
        public IReadOnlyList<string> Calls
        {
            get { lock (_gate) { return _calls.ToList(); } }
        }

        public void Send(params AdbDevice[] devices) => _lists.Writer.TryWrite(devices);

        public void StopServer()
        {
            Running = false;
            _lists.Writer.TryComplete();
        }

        public string? Locate(string? configured) => configured ?? Found;

        public Task StartServerAsync(string adb, CancellationToken cancellationToken)
        {
            Record("start-server");
            Running = true;
            return Task.CompletedTask;
        }

        public async IAsyncEnumerable<IReadOnlyList<AdbDevice>> TrackDevicesAsync([EnumeratorCancellation] CancellationToken cancellationToken)
        {
            if (!Running)
            {
                throw new AdbNotRunningException("No adb server (fake).");
            }

            await foreach (var list in _lists.Reader.ReadAllAsync(cancellationToken))
            {
                yield return list;
            }
        }

        public Task ReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken)
        {
            Record($"reverse {serial} {port}");
            return serial == FailReverseFor ? Task.FromException(new AdbException("error: device unauthorized.")) : Task.CompletedTask;
        }

        public Task RemoveReverseAsync(string adb, string serial, int port, CancellationToken cancellationToken)
        {
            Record($"remove {serial} {port}");
            return Task.CompletedTask;
        }

        private void Record(string call)
        {
            lock (_gate)
            {
                _calls.Add(call);
            }
        }
    }
}
