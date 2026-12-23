using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>
/// claude.limits (both limits with their resets, for the widget made for it), claude.5h.used and claude.7d.used (%):
/// how much of the Claude plan is used.
/// <para>
/// On demand only, and asked every <see cref="ReadEvery"/>: each reading starts Claude Code for a moment, and Anthropic
/// limits how often the usage may be asked. Between readings the last one is published again, so another page and back
/// asks nothing. Right after a limit starts again it is read sooner. Without an answer the last reading stays, marked
/// stale, and is tried again after <see cref="FirstRetry"/>, then less and less often.
/// </para>
/// </summary>
public sealed class ClaudeLimitsProvider : IDataProvider
{
    public static readonly TimeSpan ReadEvery = TimeSpan.FromMinutes(5);

    /// <summary>The least time between two readings, also around a reset and while something has to be set up.</summary>
    public static readonly TimeSpan FirstRetry = TimeSpan.FromMinutes(1);

    /// <summary>The longest wait after failures.</summary>
    public static readonly TimeSpan LastRetry = TimeSpan.FromMinutes(15);

    private readonly IClaudeLimitsSource _source;
    private readonly TimeProvider _time;
    private readonly ILogger<ClaudeLimitsProvider> _logger;

    // Only the provider's own loop touches these.
    private ClaudeLimits? _last;
    private ClaudeLimits? _published;
    private DateTimeOffset _nextRead = DateTimeOffset.MinValue;
    private int _failures;

    public ClaudeLimitsProvider(IClaudeLimitsSource source, TimeProvider time, ILogger<ClaudeLimitsProvider> logger)
    {
        _source = source;
        _time = time;
        _logger = logger;
    }

    public string Name => "claude";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new("claude.limits", DataValueType.Object,
            "The limits of your Claude plan, 5 hours and 7 days: how much is used and when each starts again. Needs Claude Code on the PC, signed in",
            Cost: DataCost.OnDemand),
        new("claude.5h.used", DataValueType.Number, "How much of the 5-hour limit of your Claude plan is used. Needs Claude Code on the PC, signed in", "%", 0, DataCost.OnDemand),
        new("claude.7d.used", DataValueType.Number, "How much of the 7-day limit of your Claude plan is used. Needs Claude Code on the PC, signed in", "%", 0, DataCost.OnDemand),
    ];

    /// <summary>A look at whose time has come, by the clock: also after the PC slept.</summary>
    public TimeSpan Interval => TimeSpan.FromSeconds(15);

    public void Collect(IDataStore store)
    {
        var now = _time.GetUtcNow();
        // Further away than any wait: the clock was set back meanwhile.
        if (_nextRead <= now || _nextRead > now + LastRetry)
        {
            Read();
            now = _time.GetUtcNow();
        }

        var limits = _last!.At(now);
        if (_failures == 0 || limits != _published)
        {
            _published = limits;
            store.Publish(new Dictionary<string, JsonNode?>
            {
                ["claude.limits"] = limits.ToJson(),
                ["claude.5h.used"] = limits.FiveHour?.Used,
                ["claude.7d.used"] = limits.SevenDay?.Used,
            });
        }

        if (_failures > 0)
        {
            store.MarkStale(Keys.Select(k => k.Key));
        }
    }

    private void Read()
    {
        try
        {
            _last = _source.Read();
            if (_failures > 0)
            {
                _logger.LogInformation("The Claude limits are back");
            }

            _failures = 0;
            var now = _time.GetUtcNow();
            var next = _last.Problem is null ? now + ReadEvery : now + FirstRetry;
            _nextRead = _last.NextReset is { } reset && reset < next ? Later(reset, now + FirstRetry) : next;
        }
        catch (Exception ex)
        {
            _failures++;
            if (_last is null or { Problem: not null })
            {
                _last = ClaudeLimits.Without(ClaudeProblem.NoAnswer);
            }

            var wait = FirstRetry * Math.Pow(2, Math.Min(_failures - 1, 10));
            _nextRead = _time.GetUtcNow() + (wait < LastRetry ? wait : LastRetry);
            if (_failures == 1)
            {
                // The words are enough for Claude Code that gives no answer; anything else is a mistake of ours.
                _logger.LogWarning(ex is ClaudeLimitsException ? null : ex,
                    "No Claude limits: {Problem} Trying again, less often each time", ex.Message);
            }
        }
    }

    private static DateTimeOffset Later(DateTimeOffset a, DateTimeOffset b) => a > b ? a : b;
}
