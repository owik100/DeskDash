using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>
/// Made-up channels that slowly grow; nothing is asked on the internet, and no key is needed. Every name is a channel,
/// but one with "nothing" in it. A key with "wrong" in it is not taken. Set <see cref="Fixed"/> to answer something else
/// in tests, or to fail.
/// </summary>
public sealed class FakeChannelSource(TimeProvider time, string service = FakeChannelSource.YouTube) : IChannelSource, IYouTubeKeyCheck
{
    public const string YouTube = "youtube";
    public const string Twitch = "twitch";

    private int _requests;

    /// <summary>When set, <see cref="GetAsync"/> returns what it returns for each channel (null: unknown), and throws what it throws.</summary>
    public Func<string, ChannelReport?>? Fixed { get; set; }

    /// <summary>How many times <see cref="GetAsync"/> was called.</summary>
    public int Requests => Volatile.Read(ref _requests);

    public string Service => service;

    public Task<FoundChannel?> FindAsync(string text, CancellationToken cancellationToken)
    {
        var name = text.Trim().TrimEnd('/').Split('/')[^1].TrimStart('@');
        return Task.FromResult(name.Length == 0 || name.Contains("nothing", StringComparison.Ordinal) ? null : new FoundChannel($"UC{name}", name));
    }

    public Task<IReadOnlyDictionary<string, ChannelReport>> GetAsync(IReadOnlyList<string> serviceIds, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _requests);
        try
        {
            var reports = new Dictionary<string, ChannelReport>();
            foreach (var id in serviceIds)
            {
                if ((Fixed is { } answer ? answer(id) : MadeUp(id)) is { } report)
                {
                    reports[id] = report;
                }
            }

            return Task.FromResult<IReadOnlyDictionary<string, ChannelReport>>(reports);
        }
        catch (Exception ex)
        {
            return Task.FromException<IReadOnlyDictionary<string, ChannelReport>>(ex);
        }
    }

    public Task CheckKeyAsync(string key, CancellationToken cancellationToken) =>
        key.Contains("wrong", StringComparison.Ordinal)
            ? Task.FromException(new ChannelException("YouTube answered with an error (400: API key not valid)."))
            : Task.CompletedTask;

    private ChannelReport MadeUp(string id)
    {
        var hours = time.GetUtcNow().ToUnixTimeSeconds() / 3600 % 10_000;
        if (service == Twitch)
        {
            return new ChannelReport(id[2..], new Uri($"https://www.twitch.tv/{Uri.EscapeDataString(id[2..])}"), 8_400 + hours / 10, null, null);
        }

        return new ChannelReport(id[2..], new Uri($"https://www.youtube.com/channel/{Uri.EscapeDataString(id)}"), 120_000 + hours / 10 * 100, 34_500_000 + hours * 900, 412);
    }
}
