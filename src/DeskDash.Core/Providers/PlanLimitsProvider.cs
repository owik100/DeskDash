using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>
/// How much of the plan of an AI service is used: {service}.limits (every limit with its reset, for the widget made for
/// it) and each limit it may have as a number, {service}.5h.used (%).
/// <para>
/// On demand only, and asked every <see cref="ReadEvery"/>: each reading starts the service's program for a moment,
/// which asks the service. Between readings the last one is published again, so another page and back
/// asks nothing. Right after a limit starts again it is read sooner. Without an answer the last reading stays, marked
/// stale, and is tried again after <see cref="FirstRetry"/>, then less and less often.
/// </para>
/// </summary>
public abstract class PlanLimitsProvider : IDataProvider
{
    public static readonly TimeSpan ReadEvery = TimeSpan.FromMinutes(5);

    /// <summary>The least time between two readings, also around a reset and while something has to be set up.</summary>
    public static readonly TimeSpan FirstRetry = TimeSpan.FromMinutes(1);

    /// <summary>The longest wait after failures.</summary>
    public static readonly TimeSpan LastRetry = TimeSpan.FromMinutes(15);

    private readonly string _service;
    private readonly (string Key, int Minutes)[] _readings;
    private readonly IPlanLimitsSource _source;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;

    // Only the provider's own loop touches these.
    private PlanLimits? _last;
    private PlanLimits? _published;
    private DateTimeOffset _nextRead = DateTimeOffset.MinValue;
    private int _failures;

    /// <param name="service">"Claude"; in lower case it starts the keys.</param>
    /// <param name="limits">The words of the {service}.limits key.</param>
    /// <param name="needs">What the user needs on the PC, the end of every description.</param>
    /// <param name="readings">The limits that are numbers of their own: "5h", "5-hour" and the length in minutes.</param>
    protected PlanLimitsProvider(
        string service,
        string limits,
        string needs,
        (string Name, string Words, int Minutes)[] readings,
        IPlanLimitsSource source,
        TimeProvider time,
        ILogger logger)
    {
        _service = service;
        Name = service.ToLowerInvariant();
        _readings = [.. readings.Select(r => ($"{Name}.{r.Name}.used", r.Minutes))];
        Keys =
        [
            new($"{Name}.limits", DataValueType.Object, $"{limits}: how much is used and when each starts again. {needs}", Cost: DataCost.OnDemand),
            .. readings.Select(r => new DataKeyInfo($"{Name}.{r.Name}.used", DataValueType.Number,
                $"How much of the {r.Words} limit of your {service} plan is used. {needs}", "%", 0, DataCost.OnDemand)),
        ];
        _source = source;
        _time = time;
        _logger = logger;
    }

    public string Name { get; }

    public IReadOnlyList<DataKeyInfo> Keys { get; }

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
            var values = new Dictionary<string, JsonNode?> { [$"{Name}.limits"] = limits.ToJson() };
            foreach (var (key, minutes) in _readings)
            {
                values[key] = limits.Used(minutes);
            }

            store.Publish(values);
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
                _logger.LogInformation("The {Service} limits are back", _service);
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
                _last = PlanLimits.Without(PlanProblem.NoAnswer);
            }

            var wait = FirstRetry * Math.Pow(2, Math.Min(_failures - 1, 10));
            _nextRead = _time.GetUtcNow() + (wait < LastRetry ? wait : LastRetry);
            if (_failures == 1)
            {
                // The words are enough for a program that gives no answer; anything else is a mistake of ours.
                _logger.LogWarning(ex is PlanLimitsException ? null : ex,
                    "No {Service} limits: {Problem} Trying again, less often each time", _service, ex.Message);
            }
        }
    }

    private static DateTimeOffset Later(DateTimeOffset a, DateTimeOffset b) => a > b ? a : b;
}

/// <summary>claude.limits, claude.5h.used and claude.7d.used.</summary>
public sealed class ClaudeLimitsProvider(IClaudeLimitsSource source, TimeProvider time, ILogger<ClaudeLimitsProvider> logger)
    : PlanLimitsProvider(
        "Claude",
        "The limits of your Claude plan, 5 hours and 7 days",
        "Needs Claude Code on the PC, signed in",
        [("5h", "5-hour", LimitWindow.FiveHours), ("7d", "7-day", LimitWindow.SevenDays)],
        source, time, logger);

/// <summary>codex.limits, and codex.5h.used, codex.7d.used and codex.30d.used, of which a plan has one or two.</summary>
public sealed class CodexLimitsProvider(ICodexLimitsSource source, TimeProvider time, ILogger<CodexLimitsProvider> logger)
    : PlanLimitsProvider(
        "Codex",
        "The limits of your Codex plan, 5 hours and 7 days, or 30 days on the free one",
        "Needs the Codex CLI on the PC, signed in with ChatGPT",
        [("5h", "5-hour", LimitWindow.FiveHours), ("7d", "7-day", LimitWindow.SevenDays), ("30d", "30-day", LimitWindow.ThirtyDays)],
        source, time, logger);

/// <summary>opencode.limits, opencode.5h.used, opencode.7d.used and opencode.30d.used.</summary>
public sealed class OpenCodeLimitsProvider(IOpenCodeLimitsSource source, TimeProvider time, ILogger<OpenCodeLimitsProvider> logger)
    : PlanLimitsProvider(
        "OpenCode",
        "The limits of your OpenCode Go plan, 5 hours, 7 days and a month",
        "Needs OpenCode 2.2 or newer on the PC, signed in to OpenCode Go",
        [("5h", "5-hour", LimitWindow.FiveHours), ("7d", "7-day", LimitWindow.SevenDays), ("30d", "monthly", LimitWindow.ThirtyDays)],
        source, time, logger);
