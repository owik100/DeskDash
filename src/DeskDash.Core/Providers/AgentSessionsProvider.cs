using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using Microsoft.Extensions.Logging;

namespace DeskDash.Core.Providers;

/// <summary>
/// ai.sessions: the open sessions of every <see cref="IAgentSessionsSource"/> in one list, the ones that wait for the user
/// first. On demand only. While a program gives no answer its last sessions stay, marked stale; one that had none does not
/// make those of the others stale.
/// </summary>
public sealed class AgentSessionsProvider(IEnumerable<IAgentSessionsSource> sources, ILogger<AgentSessionsProvider> logger) : IDataProvider
{
    public const string Key = "ai.sessions";

    /// <summary>More than anyone has open; the rest would only be sent for nothing.</summary>
    public const int Most = 30;

    // Only the provider's own loop touches these.
    private readonly Source[] _sources = [.. sources.Select(s => new Source(s))];
    private JsonNode? _published;

    public string Name => "ai-sessions";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            Key,
            DataValueType.Object,
            "The open sessions of Claude Code, Codex and OpenCode on the PC: { sessions: [{ id, app, name, folder, state, need, since }], problem }; "
                + "state is waiting (for you; need is permission or answer, when known), working or idle, since the Unix seconds of when it became so. Needs one of them on the PC",
            Cost: DataCost.OnDemand),
    ];

    public TimeSpan Interval => TimeSpan.FromSeconds(1);

    public void Collect(IDataStore store)
    {
        foreach (var source in _sources)
        {
            Read(source);
        }

        // A program that is not here is no problem as long as another one is; when none tells anything, one that is here says why.
        var problem = _sources.All(s => s.Last.Problem is not null) ? _sources.Max(s => s.Last.Problem) : null;
        var sessions = _sources
            .SelectMany(s => s.Last.Sessions.Select(session => (s.From.App, Session: session)))
            .OrderByDescending(s => s.Session.State switch { AgentState.Waiting => 2, AgentState.Working => 1, _ => 0 })
            .ThenByDescending(s => s.Session.Since ?? DateTimeOffset.MinValue)
            .Take(Most)
            .Select(s => (JsonNode)new JsonObject
            {
                ["id"] = s.Session.Id,
                ["app"] = s.App,
                ["name"] = s.Session.Name,
                ["folder"] = s.Session.Folder,
                ["state"] = s.Session.State.ToString().ToLowerInvariant(),
                ["need"] = s.Session.Need?.ToString().ToLowerInvariant(),
                ["since"] = s.Session.Since?.ToUnixTimeSeconds(),
            });
        var value = new JsonObject
        {
            ["sessions"] = new JsonArray([.. sessions]),
            ["problem"] = problem switch
            {
                AgentProblem.NotInstalled => "notInstalled",
                AgentProblem.Outdated => "outdated",
                AgentProblem.NoAnswer => "noAnswer",
                _ => null,
            },
        };

        // Publishing says the value is fresh: not every second in between of saying that it is stale.
        var failing = _sources.Any(s => s.Failing && (s.Last.Sessions.Count > 0 || _sources.All(o => o.Failing || o.Last.Problem is not null)));
        if (!failing || !JsonNode.DeepEquals(value, _published))
        {
            _published = value.DeepClone();
            store.Publish(new Dictionary<string, JsonNode?> { [Key] = value });
        }

        if (failing)
        {
            store.MarkStale([Key]);
        }
    }

    private void Read(Source source)
    {
        try
        {
            source.Last = source.From.Read();
            if (source.Failing)
            {
                logger.LogInformation("The sessions of {App} are back", source.From.App);
            }

            source.Failing = false;
        }
        catch (Exception ex)
        {
            if (!source.Failing)
            {
                // The words are enough for a program that gives no answer; anything else is a mistake of ours.
                logger.LogWarning(ex is AgentSessionsException ? null : ex, "No sessions of {App}: {Problem}", source.From.App, ex.Message);
            }

            source.Failing = true;
            if (source.Last.Problem is not null)
            {
                source.Last = AgentSessions.Without(AgentProblem.NoAnswer);
            }
        }
    }

    private sealed class Source(IAgentSessionsSource from)
    {
        public IAgentSessionsSource From => from;

        /// <summary>Until the first answer there is none.</summary>
        public AgentSessions Last { get; set; } = AgentSessions.Without(AgentProblem.NoAnswer);

        public bool Failing { get; set; }
    }
}
