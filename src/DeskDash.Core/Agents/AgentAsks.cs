using System.Security.Cryptography;
using System.Text.Json.Nodes;
using DeskDash.Core.Data;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;

namespace DeskDash.Core.Agents;

/// <summary>One answer to choose.</summary>
public sealed record AgentAskOption(string Label, string? Description);

/// <param name="Header">A word or two on what it is about.</param>
/// <param name="Multiple">More than one answer may be chosen.</param>
public sealed record AgentAskQuestion(string Question, string? Header, bool Multiple, IReadOnlyList<AgentAskOption> Options);

/// <summary>What a session of an AI program asks the user, one or more questions at once.</summary>
/// <param name="Id">Random, given here.</param>
/// <param name="App">The program: "claude".</param>
/// <param name="Session">The session's id in ai.sessions.</param>
/// <param name="Folder">The last part of the folder it works in.</param>
public sealed record AgentAsk(string Id, string App, string Session, string? Folder, DateTimeOffset At, IReadOnlyList<AgentAskQuestion> Questions);

public enum AgentAnswerResult
{
    Taken,

    /// <summary>Answered already, here or on the computer, or the program went on without it.</summary>
    Gone,

    /// <summary>Not an answer to these questions.</summary>
    Wrong,
}

/// <summary>
/// The questions AI programs on this computer wait with, for the devices allowed to answer them. The program asks on the
/// computer at the same time and the first answer counts. It does not say when it was answered there, so while a question
/// is held the sessions are watched: one that waited and does not any more has its answer. Kept in memory only. The
/// questions of a program that does not bring them are looked for (<see cref="IAgentAskSource"/>).
/// </summary>
/// <param name="store">Asked for only when a question waits: the store is made of every provider's keys, this one's too.</param>
public sealed class AgentAsks(Func<IDataStore> store, DemandTracker demand, TimeProvider time, IEnumerable<IAgentAskSource> sources)
{
    /// <summary>More than anyone has open at once; the oldest is let go.</summary>
    public const int Most = 10;

    private static readonly TimeSpan LookEvery = TimeSpan.FromSeconds(1);

    private readonly Lock _gate = new();
    private readonly List<Held> _held = [];
    private readonly IAgentAskSource[] _sources = [.. sources];

    /// <summary>The questions that wait now, the oldest first.</summary>
    public IReadOnlyList<AgentAsk> Pending
    {
        get
        {
            AgentAsk[] held;
            lock (_gate)
            {
                held = [.. _held.Select(h => h.Ask)];
            }

            return [.. held.Concat(_sources.SelectMany(s => s.Look())).OrderBy(a => a.At)];
        }
    }

    /// <summary>
    /// Holds the questions until a device answers them: the labels chosen for each. Null when they were answered on the
    /// computer or the same session asks something newer; cancelled with <paramref name="cancellationToken"/>.
    /// </summary>
    public async Task<IReadOnlyList<IReadOnlyList<string>>?> AskAsync(
        string app, string session, string? folder, IReadOnlyList<AgentAskQuestion> questions, CancellationToken cancellationToken)
    {
        var held = new Held(new AgentAsk(Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8)), app, session, folder, time.GetUtcNow(), questions));
        lock (_gate)
        {
            // A session asks one thing at a time.
            foreach (var old in _held.Where(h => h.Ask.Session == session).Concat(_held.Take(_held.Count + 1 - Most)).Distinct().ToList())
            {
                _held.Remove(old);
                old.Answer.TrySetResult(null);
            }

            _held.Add(held);
        }

        var watcher = $"ask:{held.Ask.Id}";
        demand.Subscribe(watcher, [AgentSessionsProvider.Key]);
        try
        {
            var waited = false;
            while (true)
            {
                try
                {
                    return await held.Answer.Task.WaitAsync(LookEvery, time, cancellationToken);
                }
                catch (TimeoutException)
                {
                    var waits = Waits(session);
                    if (waited && waits == false)
                    {
                        return null;
                    }

                    waited |= waits == true;
                }
            }
        }
        finally
        {
            demand.RemoveClient(watcher);
            lock (_gate)
            {
                _held.Remove(held);
            }
        }
    }

    /// <param name="answers">For each question the labels chosen: one, or more where that is allowed.</param>
    /// <exception cref="AgentSessionsException">The program did not take the answer.</exception>
    public AgentAnswerResult Answer(string id, IReadOnlyList<IReadOnlyList<string>?>? answers)
    {
        lock (_gate)
        {
            if (_held.Find(h => h.Ask.Id == id) is { } held)
            {
                if (!Fit(held.Ask, answers))
                {
                    return AgentAnswerResult.Wrong;
                }

                _held.Remove(held);
                return held.Answer.TrySetResult([.. answers!.Select(a => a!)]) ? AgentAnswerResult.Taken : AgentAnswerResult.Gone;
            }
        }

        foreach (var source in _sources)
        {
            if (source.Look().FirstOrDefault(a => a.Id == id) is { } ask)
            {
                return Fit(ask, answers) ? source.Answer(ask, [.. answers!.Select(a => a!)]) : AgentAnswerResult.Wrong;
            }
        }

        return AgentAnswerResult.Gone;
    }

    private static bool Fit(AgentAsk ask, IReadOnlyList<IReadOnlyList<string>?>? answers) =>
        answers is not null && answers.Count == ask.Questions.Count && ask.Questions.Zip(answers).All(pair => Fits(pair.First, pair.Second));

    private static bool Fits(AgentAskQuestion question, IReadOnlyList<string>? chosen) =>
        chosen is { Count: > 0 }
        && (question.Multiple || chosen.Count == 1)
        && chosen.Distinct(StringComparer.Ordinal).Count() == chosen.Count
        && chosen.All(label => question.Options.Any(o => o.Label == label));

    /// <summary>Whether the session waits for the user; null while that is not known.</summary>
    private bool? Waits(string session)
    {
        if (store().Get(AgentSessionsProvider.Key) is not { Stale: false, Value: JsonObject value } || value["sessions"] is not JsonArray sessions || value["problem"] is not null)
        {
            return null;
        }

        return sessions.OfType<JsonObject>().Any(s => (string?)s["id"] == session && (string?)s["state"] == "waiting");
    }

    private sealed class Held(AgentAsk ask)
    {
        public AgentAsk Ask => ask;

        public TaskCompletionSource<IReadOnlyList<IReadOnlyList<string>>?> Answer { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}
