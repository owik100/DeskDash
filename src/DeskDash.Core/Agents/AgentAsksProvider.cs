using System.Text.Json.Nodes;
using DeskDash.Core.Data;

namespace DeskDash.Core.Agents;

/// <summary>
/// ai.asks: only that there are questions, by their ids, so a device knows when to read them. What they say is not data
/// for everyone who reads data: GET /api/ai/asks gives it to the devices allowed to answer.
/// </summary>
public sealed class AgentAsksProvider(AgentAsks asks) : IDataProvider
{
    public const string Key = "ai.asks";

    public string Name => "ai-asks";

    public IReadOnlyList<DataKeyInfo> Keys { get; } =
    [
        new(
            Key,
            DataValueType.Object,
            "The questions of AI programs that wait for an answer: { ids }. GET /api/ai/asks has them, for a device allowed to answer",
            Cost: DataCost.OnDemand,
            Listed: false),
    ];

    public TimeSpan Interval => TimeSpan.FromMilliseconds(500);

    public void Collect(IDataStore store) => store.Publish(new Dictionary<string, JsonNode?>
    {
        [Key] = new JsonObject { ["ids"] = new JsonArray([.. asks.Pending.Select(a => (JsonNode)a.Id)]) },
    });
}
